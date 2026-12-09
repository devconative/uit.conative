import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

vi.mock('node:child_process', () => ({ execFile: vi.fn() }));

import { execFile } from 'node:child_process';
import type { Env } from '../interfaces';
import { loadEnv, readJson } from '../modules/env';
import { loadClaudeConfig, runClaudeJson } from '../modules/collector/services/claude';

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

// Task 3 이전의 lol-patch 인자 배열(원소·값 기준 비교 기준).
const LOL_ARGV_BEFORE = ['-p', '--output-format', 'json', '--tools', '', '--no-session-persistence', '--disable-slash-commands', '--model', 'sonnet'];

describe('runClaudeJson 텍스트 모드 인자', () => {
    beforeEach(() => {
        mockedExec.mockReset();
    });

    it('lol-patch 인자는 변경 전과 같은 원소·값이고 stdin은 프롬프트 문자열이다', async () => {
        respond(JSON.stringify({ result: '{"a":1}' }));
        await runClaudeJson('lol-patch', '요청', isA, { env });
        const [, args] = mockedExec.mock.calls[0] as [string, string[]];
        expect([...args].sort()).toEqual([...LOL_ARGV_BEFORE].sort());
        expect(args).toEqual(['-p', '--tools', '', '--no-session-persistence', '--disable-slash-commands', '--output-format', 'json', '--model', 'sonnet']);
        expect(typeof stdinEnd.mock.calls.at(-1)?.[0]).toBe('string');
    });
});

describe('runClaudeJson 이미지 모드', () => {
    const images = [{ mediaType: 'image/png', data: Buffer.from('PNGDATA') }];
    const resultLine = (result: string, extra: object = {}) => JSON.stringify({ type: 'result', is_error: false, result, ...extra });

    beforeEach(() => {
        mockedExec.mockReset();
        stdinEnd.mockReset();
    });

    it('이미지 인자·모델을 쓰고 stdin에 user 메시지 한 줄(image 먼저, text에 프롬프트)을 보낸다', async () => {
        respond(`${JSON.stringify({ type: 'system' })}\n${resultLine('{"a":1}')}\n`);
        expect(await runClaudeJson('maple-sunday', '요청 본문', isA, { env, images })).toEqual({ a: 1 });
        const [, args] = mockedExec.mock.calls[0] as [string, string[]];
        expect(args).toEqual([
            '-p',
            '--tools',
            '',
            '--no-session-persistence',
            '--disable-slash-commands',
            '--input-format',
            'stream-json',
            '--output-format',
            'stream-json',
            '--verbose',
            '--model',
            'haiku'
        ]);
        const written = String(stdinEnd.mock.calls[0]?.[0]);
        expect(written.endsWith('\n')).toBe(true);
        expect(written.trim().split('\n')).toHaveLength(1);
        const message = JSON.parse(written) as { type: string; message: { role: string; content: { type: string; text?: string; source?: unknown }[] } };
        expect(message.type).toBe('user');
        expect(message.message.role).toBe('user');
        expect(message.message.content[0]).toEqual({
            type: 'image',
            source: { type: 'base64', media_type: 'image/png', data: Buffer.from('PNGDATA').toString('base64') }
        });
        expect(message.message.content[1]?.type).toBe('text');
        expect(message.message.content[1]?.text).toContain('테스트용 프롬프트(maple-sunday).');
        expect(message.message.content[1]?.text).toContain('요청 본문');
    });

    it('토큰은 인자·stdin에 없다', async () => {
        respond(resultLine('{"a":1}'));
        await runClaudeJson('maple-sunday', '요청', isA, { env, images });
        const [, args] = mockedExec.mock.calls[0] as [string, string[]];
        expect(JSON.stringify(args)).not.toContain(TOKEN);
        expect(String(stdinEnd.mock.calls[0]?.[0])).not.toContain(TOKEN);
    });

    it('여러 줄 중 마지막 result 줄을 쓴다', async () => {
        respond([JSON.stringify({ type: 'assistant' }), resultLine('{"a":1}'), resultLine('{"a":2}')].join('\n'));
        expect(await runClaudeJson('maple-sunday', '요청', isA, { env, images })).toEqual({ a: 2 });
    });

    it('result 줄이 없으면 던진다', async () => {
        respond(JSON.stringify({ type: 'assistant' }));
        await expect(runClaudeJson('maple-sunday', '요청', isA, { env, images })).rejects.toThrow(/result가 없습니다/);
    });

    it('줄이 JSON이 아니면 던진다', async () => {
        respond('not json');
        await expect(runClaudeJson('maple-sunday', '요청', isA, { env, images })).rejects.toThrow(/JSON/);
    });

    it('is_error면 일반 메시지로 던진다', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        respond(resultLine('Credit balance is too low', { is_error: true }));
        const error = await runClaudeJson('maple-sunday', '요청', isA, { env, images }).catch((e: Error) => e);
        expect((error as Error).message).not.toMatch(/Credit/);
        log.mockRestore();
    });
});

describe('claude 표준 로그 줄', () => {
    const limitText = "You've hit your weekly limit · resets 4am (Asia/Seoul)";
    const limitJson = JSON.stringify({ type: 'result', is_error: true, result: limitText });
    const exitError = Object.assign(new Error('Command failed'), { code: 1 });
    let errorSpy: MockInstance<typeof console.error>;
    let logSpy: MockInstance<typeof console.log>;
    const lines = (spy: MockInstance<(...args: unknown[]) => void>): string[] => spy.mock.calls.map((call) => String(call[0]));

    beforeEach(() => {
        mockedExec.mockReset();
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    });

    afterEach(() => {
        errorSpy.mockRestore();
        logSpy.mockRestore();
    });
    it('종료 코드 1 + 한도 JSON이면 한도 줄을 감지할 때마다 남긴다(두 번 불러도 두 줄)', async () => {
        const run = runClaudeJson;
        respond(limitJson, exitError);
        await expect(run('lol-patch', '요청', isA, { env })).rejects.toThrow(/종료 코드 1/);
        await expect(run('lol-patch', '요청', isA, { env })).rejects.toThrow(/종료 코드 1/);
        expect(lines(errorSpy).filter((line) => line.startsWith('[claude:limit]'))).toEqual([
            `[claude:limit] uit ${limitText}`,
            `[claude:limit] uit ${limitText}`
        ]);
    });

    it('종료 코드 1 + 빈 stdout이면 한도 줄이 없다', async () => {
        const run = runClaudeJson;
        respond('', exitError);
        await expect(run('lol-patch', '요청', isA, { env })).rejects.toThrow(/종료 코드 1/);
        expect(lines(errorSpy).some((line) => line.includes('[claude:limit]'))).toBe(false);
    });

    it('종료 코드 0 + is_error 한도 문구면 한도 줄을 남긴다', async () => {
        const run = runClaudeJson;
        respond(limitJson);
        await expect(run('lol-patch', '요청', isA, { env })).rejects.toThrow(/오류를 돌려줬습니다/);
        expect(lines(errorSpy)).toContain(`[claude:limit] uit ${limitText}`);
    });

    it('성공하면 사용량 줄(비용 포함)만 남기고 한도 줄은 없다', async () => {
        const run = runClaudeJson;
        respond(JSON.stringify({ is_error: false, result: '{"a":1}', total_cost_usd: 0.0123, usage: { input_tokens: 5, output_tokens: 7 } }));
        await run('lol-patch', '요청', isA, { env });
        expect(lines(logSpy)).toEqual(['[claude:usage] model=sonnet cost=0.0123 usage={"input_tokens":5,"output_tokens":7}']);
        expect(lines(errorSpy).some((line) => line.includes('[claude:limit]'))).toBe(false);
    });

    it('이미지 모드(stream-json)에서 종료 코드 1이어도 result 줄의 한도 문구를 남긴다', async () => {
        const run = runClaudeJson;
        respond(`${JSON.stringify({ type: 'system' })}\n${limitJson}\n`, exitError);
        await expect(run('maple-sunday', '요청', isA, { env, images: [{ mediaType: 'image/png', data: Buffer.from('x') }] })).rejects.toThrow(/종료 코드 1/);
        expect(lines(errorSpy)).toContain(`[claude:limit] uit ${limitText}`);
    });
});

describe('loadClaudeConfig', () => {
    it('실제 config/claude.json이 검증을 통과한다', () => {
        const config = loadClaudeConfig();
        expect(config.tasks['maple-sunday'].model).toBe('haiku');
        expect(config.tasks['lol-patch'].model).toBe('sonnet');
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
