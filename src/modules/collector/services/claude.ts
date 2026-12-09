import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ClaudeConfig, Env, JobModuleName } from '../../../interfaces';
import { getEnv, isObject, readJson, validate, type Shape } from '../../env';

const CLAUDE_FILE = 'config/claude.json';
const TASK_SHAPE: Shape = { model: 'string' };
const CLAUDE_SHAPE: Shape = {
    args: 'string[]',
    textArgs: 'string[]',
    imageArgs: 'string[]',
    logChars: { stderr: 'number', cliError: 'number' },
    tasks: { 'lol-patch': TASK_SHAPE, 'maple-sunday': TASK_SHAPE }
};
const FENCE = /^```(?:json)?\s*\n([\s\S]*?)\n```$/;

export function loadClaudeConfig(file: string = CLAUDE_FILE): ClaudeConfig {
    const config = readJson(file);
    validate(config, CLAUDE_SHAPE, file);
    return config as unknown as ClaudeConfig;
}

const LIMIT_PATTERN = /hit your .*limit/i;
// 한도 안내는 감지할 때마다 남기고, 알림 중복은 운영 모니터가 거른다.

/** CLI stdout(JSON 한 덩어리 또는 stream-json 줄들)에서 result 객체를 찾는다. 읽을 수 없으면 undefined. */
function parseOuter(stdout: string): Record<string, unknown> | undefined {
    const parse = (text: string): unknown => {
        try {
            return JSON.parse(text);
        } catch {
            return undefined;
        }
    };
    const whole = parse(stdout);
    if (isObject(whole)) return whole;
    for (const line of stdout.split('\n').reverse()) {
        const parsed = parse(line);
        if (isObject(parsed) && parsed.type === 'result') return parsed;
    }
    return undefined;
}

/** 모니터가 읽는 표준 줄: 사용량(`[claude:usage]`, 실패한 호출도 비용이 든다)과 구독 한도(`[claude:limit]`). */
function logOutcome(stdout: string, model: string): void {
    const outer = parseOuter(stdout);
    if (outer === undefined) return;
    if (typeof outer.total_cost_usd === 'number') {
        console.log(`[claude:usage] model=${model} cost=${outer.total_cost_usd} usage=${JSON.stringify(outer.usage)}`);
    }
    if (outer.is_error === true && typeof outer.result === 'string' && LIMIT_PATTERN.test(outer.result)) {
        const text = outer.result.trim();
        console.error(`[claude:limit] uit ${text}`);
    }
}

function run(env: Env, config: ClaudeConfig, args: string[], prompt: string, token: string, model: string): Promise<string> {
    return new Promise((resolvePromise, reject) => {
        const child = execFile(
            env.ai.claudeBin,
            args,
            // 토큰은 자식 프로세스 환경에만 싣는다(인자·로그·오류 메시지에 넣지 않음).
            { env: { ...process.env, CLAUDE_CODE_OAUTH_TOKEN: token }, timeout: env.ai.timeoutMs },
            (error, stdout, stderr) => {
                logOutcome(String(stdout), model);
                if (error) {
                    if (stderr) console.error(`[claude] stderr: ${String(stderr).slice(0, config.logChars.stderr)}`);
                    reject(
                        new Error(
                            `claude CLI 실패: ${error.killed ? `${env.ai.timeoutMs}ms timeout` : 'code' in error ? `종료 코드 ${String(error.code)}` : '실행 오류'}`
                        )
                    );
                } else {
                    resolvePromise(String(stdout));
                }
            }
        );
        // CLI가 일찍 끝나면 stdin 쓰기가 EPIPE를 낸다. 실패는 위 콜백이 알리므로 여기서는 삼킨다(안 그러면 프로세스가 죽음).
        child.stdin?.on('error', () => undefined);
        child.stdin?.end(prompt);
    });
}

export interface ClaudeImage {
    mediaType: string;
    data: Buffer;
}

/** stream-json 출력(줄마다 JSON)에서 마지막 `type: "result"` 줄을 찾는다. */
function lastResultLine(stdout: string): unknown {
    let found: unknown;
    for (const line of stdout.split('\n')) {
        if (line.trim() === '') continue;
        let parsed: unknown;
        try {
            parsed = JSON.parse(line);
        } catch {
            throw new Error('claude CLI 출력이 JSON이 아닙니다');
        }
        if (isObject(parsed) && parsed.type === 'result') found = parsed;
    }
    if (found === undefined) throw new Error('claude CLI 출력에 result가 없습니다');
    return found;
}

/**
 * `claude -p`를 한 번 불러 JSON 응답을 받는다. 프롬프트는 `<paths.prompts>/<작업>.md` 내용 + 요청 본문을 stdin으로 보낸다.
 * 이미지가 있으면 stdin에 stream-json user 메시지(image 블록들 + 프롬프트 text 블록) 한 줄을 보내고 stream-json 출력의 result 줄을 읽는다(도구는 계속 0개).
 * CLI 출력 `{ is_error, result }`의 result(문자열, ```json 울타리가 있으면 한 겹 벗김)를 JSON으로 읽고 validate로 확인한다. 실패는 모두 던진다.
 */
export async function runClaudeJson<T>(
    task: JobModuleName,
    userPrompt: string,
    validateResult: (value: unknown) => value is T,
    options: { env?: Env; config?: ClaudeConfig; images?: ClaudeImage[] } = {}
): Promise<T> {
    const env = options.env ?? getEnv();
    const config = options.config ?? loadClaudeConfig();
    const token = env.tokens.claudeCodeOauthToken;
    if (token === null) throw new Error('Claude 토큰이 없습니다(token-info.json)');

    const promptFile = readFileSync(resolve(process.cwd(), env.paths.prompts, `${task}.md`), 'utf8');
    const prompt = `${promptFile}\n\n${userPrompt}`;
    const images = options.images ?? [];
    const model = config.tasks[task].model;
    let stdout: string;
    if (images.length === 0) {
        stdout = await run(env, config, [...config.args, ...config.textArgs, '--model', model], prompt, token, model);
    } else {
        const content = [
            ...images.map((image) => ({ type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data.toString('base64') } })),
            { type: 'text', text: prompt }
        ];
        const message = JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n';
        stdout = await run(env, config, [...config.args, ...config.imageArgs, '--model', model], message, token, model);
    }

    let outer: unknown;
    if (images.length === 0) {
        try {
            outer = JSON.parse(stdout);
        } catch {
            throw new Error('claude CLI 출력이 JSON이 아닙니다');
        }
    } else {
        outer = lastResultLine(stdout);
    }
    if (!isObject(outer) || typeof outer.result !== 'string') throw new Error('claude CLI 출력에 result가 없습니다');
    if (outer.is_error === true) {
        // CLI 문구는 /api/status로 공개되는 오류 메시지에 넣지 않고 로그에만 남긴다.
        console.error(`[claude] CLI 오류: ${outer.result.slice(0, config.logChars.cliError)}`);
        throw new Error('claude CLI가 오류를 돌려줬습니다');
    }

    const text = outer.result.trim();
    let value: unknown;
    try {
        value = JSON.parse(FENCE.exec(text)?.[1] ?? text);
    } catch {
        throw new Error('Claude 응답이 JSON이 아닙니다');
    }
    if (!validateResult(value)) throw new Error('Claude 응답이 검증을 통과하지 못했습니다');
    return value;
}
