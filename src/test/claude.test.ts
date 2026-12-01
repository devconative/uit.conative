import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:child_process', () => ({ execFile: vi.fn() }));

import { execFile } from 'node:child_process';
import type { Env } from '../interfaces';
import { loadEnv, readJson } from '../modules/env';
import { runClaudeJson } from '../modules/collector/services/claude';

type Callback = (error: Error | null, stdout: string, stderr: string) => void;
const mockedExec = vi.mocked(execFile) as unknown as ReturnType<typeof vi.fn>;
const stdinEnd = vi.fn();

function respond(stdout: string, error: Error | null = null): void {
    mockedExec.mockImplementation((...args: unknown[]) => {
        const callback = args[args.length - 1] as Callback;
        queueMicrotask(() => callback(error, stdout, ''));
        return { stdin: { end: stdinEnd, on: vi.fn() } };
    });
}

const TOKEN = 'sk-test-secret-token';
const base = loadEnv({ runtimeBase: 'config/runtime.test.json' });
const env: Env = { ...base, paths: { ...base.paths, prompts: resolve('test/fixtures/prompts') }, tokens: { claudeCodeOauthToken: TOKEN } };
const isA = (value: unknown): value is { a: number } => typeof value === 'object' && value !== null && typeof (value as { a?: unknown }).a === 'number';

describe('runClaudeJson', () => {
    beforeEach(() => {
        mockedExec.mockReset();
        stdinEnd.mockReset();
    });

    it('result 안의 JSON을 검증해 돌려준다', async () => {
        respond(JSON.stringify({ is_error: false, result: '{"a":1}' }));
        expect(await runClaudeJson('lol-patch', '요청', isA, { env })).toEqual({ a: 1 });
    });

    it('```json 울타리가 있으면 한 겹 벗긴다', async () => {
        respond(JSON.stringify({ result: '```json\n{"a":2}\n```' }));
        expect(await runClaudeJson('lol-patch', '요청', isA, { env })).toEqual({ a: 2 });
    });

    it('모델은 claude.json에서 와서 인자에 들어간다', async () => {
        respond(JSON.stringify({ result: '{"a":1}' }));
        await runClaudeJson('lol-patch', '요청', isA, { env });
        const config = readJson('config/claude.json') as { tasks: { 'lol-patch': { model: string } } };
        const [bin, args] = mockedExec.mock.calls[0] as [string, string[]];
        expect(bin).toBe('claude');
        expect(config.tasks['lol-patch'].model).toBe('sonnet');
        expect(args.slice(args.indexOf('--model'))).toEqual(['--model', 'sonnet']);
        expect(args).toContain('-p');
    });

    it('프롬프트 파일 + 요청을 stdin으로 보낸다', async () => {
        respond(JSON.stringify({ result: '{"a":1}' }));
        await runClaudeJson('lol-patch', '요청 본문', isA, { env });
        const written = String(stdinEnd.mock.calls[0]?.[0]);
        expect(written).toContain('테스트용 프롬프트(lol-patch).');
        expect(written).toContain('요청 본문');
    });

    it('토큰은 자식 프로세스 환경에만 가고 인자·stdin에는 없다', async () => {
        respond(JSON.stringify({ result: '{"a":1}' }));
        await runClaudeJson('lol-patch', '요청', isA, { env });
        const [, args, options] = mockedExec.mock.calls[0] as [string, string[], { env: Record<string, string> }];
        expect(options.env.CLAUDE_CODE_OAUTH_TOKEN).toBe(TOKEN);
        expect(JSON.stringify(args)).not.toContain(TOKEN);
        expect(String(stdinEnd.mock.calls[0]?.[0])).not.toContain(TOKEN);
    });

    it('토큰이 없으면 CLI를 부르지 않고 던진다', async () => {
        await expect(runClaudeJson('lol-patch', '요청', isA, { env: { ...env, tokens: { claudeCodeOauthToken: null } } })).rejects.toThrow(/토큰/);
        expect(mockedExec).not.toHaveBeenCalled();
    });

    it('stdout이 JSON이 아니면 던진다', async () => {
        respond('not json');
        await expect(runClaudeJson('lol-patch', '요청', isA, { env })).rejects.toThrow(/JSON/);
    });

    it('result 본문이 깨진 JSON이면 던진다', async () => {
        respond(JSON.stringify({ result: '{"a":' }));
        await expect(runClaudeJson('lol-patch', '요청', isA, { env })).rejects.toThrow(/JSON/);
    });

    it('검증에 실패하면 던진다', async () => {
        respond(JSON.stringify({ result: '{"a":"x"}' }));
        await expect(runClaudeJson('lol-patch', '요청', isA, { env })).rejects.toThrow(/검증/);
    });

    it('is_error면 일반 메시지로 던지고 CLI 문구는 stderr 로그에만 남긴다', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        respond(JSON.stringify({ is_error: true, result: 'Credit balance is too low' }));
        const error = await runClaudeJson('lol-patch', '요청', isA, { env }).catch((e: Error) => e);
        expect((error as Error).message).not.toMatch(/Credit/);
        expect((error as Error).message).not.toContain(TOKEN);
        expect(log).toHaveBeenCalledWith(expect.stringContaining('Credit balance'));
        log.mockRestore();
    });

    it('CLI가 실패하면(종료 코드·timeout) 던진다', async () => {
        respond('', new Error('Command failed'));
        await expect(runClaudeJson('lol-patch', '요청', isA, { env })).rejects.toThrow(/claude CLI/);
    });
});

describe('readJson', () => {
    it('깨진 JSON이면 파일 이름만 말하고 내용은 오류에 싣지 않는다', () => {
        const dir = mkdtempSync(join(tmpdir(), 'uit-secret-'));
        const file = join(dir, 'token-info.json');
        writeFileSync(file, '{ "claudeCodeOauthToken": "sk-LEAKME" ');
        let message = '';
        try {
            readJson(file);
        } catch (e) {
            message = (e as Error).message;
        }
        expect(message).toContain('token-info.json');
        expect(message).not.toContain('LEAKME');
    });
});
