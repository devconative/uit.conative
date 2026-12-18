import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../modules/env';

function tempJson(value: unknown): string {
    const file = join(mkdtempSync(join(tmpdir(), 'uit-env-')), 'runtime.json');
    writeFileSync(file, JSON.stringify(value));
    return file;
}

const validBase = {
    server: { nodeEnv: 'test', port: 19000 },
    paths: { data: 'data', public: 'public', prompts: 'config/prompts' },
    ai: { claudeBin: 'claude', timeoutMs: 1000 },
    logging: { level: 'silent', access: false },
    http: { timeoutMs: 1000, userAgent: 'test' }
};

describe('loadEnv', () => {
    it('--runtime-base 파일을 기본값으로 쓰고 비밀 파일은 읽지 않는다', () => {
        const env = loadEnv({ runtimeBase: 'config/runtime.test.json' });
        expect(env.server.port).toBe(18070);
        expect(env.nexon.apiKey).toBeNull();
        expect(env.neople.apiKey).toBeNull();
        expect(env.push).toBeNull();
        expect(env.tokens.claudeCodeOauthToken).toBeNull();
    });

    it('--runtime 파일을 깊게 병합한다', () => {
        const runtime = tempJson({ server: { port: 19999 } });
        const env = loadEnv({ runtimeBase: 'config/runtime.test.json', runtime });
        expect(env.server.port).toBe(19999);
        expect(env.server.nodeEnv).toBe('test');
    });

    it('runtime json에 tokens 키가 있으면 던진다', () => {
        const base = tempJson({ ...validBase, tokens: { claudeCodeOauthToken: 'x' } });
        expect(() => loadEnv({ runtimeBase: base })).toThrow(/tokens/);
    });

    it('runtime json에 nexon 키가 있으면 던진다', () => {
        const base = tempJson({ ...validBase, nexon: { apiKey: 'x' } });
        expect(() => loadEnv({ runtimeBase: base })).toThrow(/nexon/);
    });

    it('runtime json에 neople 키가 있으면 던진다', () => {
        const base = tempJson({ ...validBase, neople: { apiKey: 'x' } });
        expect(() => loadEnv({ runtimeBase: base })).toThrow(/neople/);
    });

    it('runtime json에 push 키가 있으면 던진다', () => {
        const base = tempJson({ ...validBase, push: { projectId: 'x', clientEmail: 'x', privateKey: 'x' } });
        expect(() => loadEnv({ runtimeBase: base })).toThrow(/push/);
    });

    it('모르는 키가 있으면 던진다', () => {
        const base = tempJson({ ...validBase, server: { ...validBase.server, extra: 1 } });
        expect(() => loadEnv({ runtimeBase: base })).toThrow(/server: 모르는 키 extra/);
    });

    it('빠진 키가 있으면 던진다', () => {
        const base = tempJson({ ...validBase, ai: { claudeBin: 'claude' } });
        expect(() => loadEnv({ runtimeBase: base })).toThrow(/ai\.timeoutMs/);
    });

    it('값의 타입이 다르면 던진다', () => {
        const base = tempJson({ ...validBase, server: { nodeEnv: 'test', port: '80' } });
        expect(() => loadEnv({ runtimeBase: base })).toThrow(/server\.port/);
    });
});
