import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Env, LoadEnvOptions, PushSecret } from '../interfaces';

export type Shape = { [key: string]: 'string' | 'number' | 'boolean' | 'string[]' | 'array' | Shape };

const CONFIG_SHAPE: Shape = {
    server: { nodeEnv: 'string', port: 'number' },
    paths: { data: 'string', public: 'string', prompts: 'string' },
    ai: { claudeBin: 'string', timeoutMs: 'number' },
    logging: { level: 'string', access: 'boolean' },
    api: { cacheMaxAgeSec: 'number', corsOrigins: 'string[]' },
    http: { timeoutMs: 'number', userAgent: 'string' }
};
const TOKEN_SHAPE: Shape = { claudeCodeOauthToken: 'string' };
const NEXON_SHAPE: Shape = { apiKey: 'string' };
const NEOPLE_SHAPE: Shape = { apiKey: 'string' };
const PUSH_SHAPE: Shape = { projectId: 'string', clientEmail: 'string', privateKey: 'string' };

const RUNTIME_FILE = 'config/runtime.json';
const TOKEN_FILE = 'config/token-info.json';
const NEXON_FILE = 'config/nexon-info.json';
const NEOPLE_FILE = 'config/neople-info.json';
const PUSH_FILE = 'config/push-info.json';

export type Json = { [key: string]: unknown };

export function isObject(value: unknown): value is Json {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 깨진 JSON이면 파일 이름만 말한다(Node의 메시지는 내용 조각을 인용해 비밀 값이 샐 수 있음). */
export function readJson(file: string): Json {
    const text = readFileSync(resolve(process.cwd(), file), 'utf8');
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        throw new Error(`${file}: JSON 형식이 잘못되었습니다`);
    }
    if (!isObject(parsed)) throw new Error(`${file}: 최상위가 객체가 아닙니다`);
    return parsed;
}

function deepMerge(base: Json, overlay: Json): Json {
    const result: Json = { ...base };
    for (const [key, value] of Object.entries(overlay)) {
        const current = result[key];
        result[key] = isObject(current) && isObject(value) ? deepMerge(current, value) : value;
    }
    return result;
}

export function validate(value: unknown, shape: Shape, where: string): void {
    if (!isObject(value)) throw new Error(`${where}: 객체여야 합니다`);
    for (const key of Object.keys(value)) {
        if (!(key in shape)) throw new Error(`${where}: 모르는 키 ${key}`);
    }
    for (const [key, expected] of Object.entries(shape)) {
        const actual = value[key];
        const path = `${where}.${key}`;
        if (actual === undefined) throw new Error(`${path}: 키가 없습니다`);
        if (expected === 'string[]') {
            if (!Array.isArray(actual) || actual.some((item) => typeof item !== 'string')) throw new Error(`${path}: 문자열 배열이어야 합니다`);
        } else if (expected === 'array') {
            if (!Array.isArray(actual)) throw new Error(`${path}: 배열이어야 합니다`);
        } else if (typeof expected === 'string') {
            if (typeof actual !== expected) throw new Error(`${path}: ${expected}이어야 합니다`);
        } else {
            validate(actual, expected, path);
        }
    }
}

function readSecret<T>(file: string, shape: Shape): T | null {
    if (!existsSync(resolve(process.cwd(), file))) return null;
    const secret = readJson(file);
    validate(secret, shape, file);
    return secret as T;
}

export function loadEnv(options: LoadEnvOptions = {}): Env {
    let merged = readJson(options.runtimeBase ?? RUNTIME_FILE);
    if (options.runtime) merged = deepMerge(merged, readJson(options.runtime));
    validate(merged, CONFIG_SHAPE, 'runtime');

    const token = options.runtimeBase ? null : readSecret<{ claudeCodeOauthToken: string }>(TOKEN_FILE, TOKEN_SHAPE);
    const nexon = options.runtimeBase ? null : readSecret<{ apiKey: string }>(NEXON_FILE, NEXON_SHAPE);
    const neople = options.runtimeBase ? null : readSecret<{ apiKey: string }>(NEOPLE_FILE, NEOPLE_SHAPE);
    const push = options.runtimeBase ? null : readSecret<PushSecret>(PUSH_FILE, PUSH_SHAPE);
    return {
        ...(merged as unknown as Omit<Env, 'tokens' | 'nexon' | 'neople' | 'push'>),
        tokens: { claudeCodeOauthToken: token?.claudeCodeOauthToken ?? null },
        nexon: { apiKey: nexon?.apiKey ?? null },
        // 키를 비워 둔 파일은 없는 것과 같다(예시 파일을 복사만 한 상태)
        neople: { apiKey: neople?.apiKey || null },
        push
    };
}

function argValue(argv: string[], name: string): string | undefined {
    const index = argv.indexOf(name);
    return index === -1 ? undefined : argv[index + 1];
}

let cached: Env | null = null;

/** 프로세스 인자(--runtime, --runtime-base)로 한 번만 읽는 운영용 설정. 테스트는 loadEnv를 직접 쓴다. */
export function getEnv(): Env {
    cached ??= loadEnv({ runtime: argValue(process.argv, '--runtime'), runtimeBase: argValue(process.argv, '--runtime-base') });
    return cached;
}
