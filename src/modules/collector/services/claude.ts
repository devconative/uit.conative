import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ClaudeConfig, Env, JobModuleName } from '../../../interfaces';
import { getEnv, isObject, readJson, validate, type Shape } from '../../env';

const CLAUDE_FILE = 'config/claude.json';
const TASK_SHAPE: Shape = { model: 'string' };
const CLAUDE_SHAPE: Shape = {
    args: 'string[]',
    logChars: { stderr: 'number', cliError: 'number' },
    tasks: { 'lol-patch': TASK_SHAPE, 'maple-sunday': TASK_SHAPE }
};
const FENCE = /^```(?:json)?\s*\n([\s\S]*?)\n```$/;

export function loadClaudeConfig(file: string = CLAUDE_FILE): ClaudeConfig {
    const config = readJson(file);
    validate(config, CLAUDE_SHAPE, file);
    return config as unknown as ClaudeConfig;
}

function run(env: Env, config: ClaudeConfig, args: string[], prompt: string, token: string): Promise<string> {
    return new Promise((resolvePromise, reject) => {
        const child = execFile(
            env.ai.claudeBin,
            args,
            // 토큰은 자식 프로세스 환경에만 싣는다(인자·로그·오류 메시지에 넣지 않음).
            { env: { ...process.env, CLAUDE_CODE_OAUTH_TOKEN: token }, timeout: env.ai.timeoutMs },
            (error, stdout, stderr) => {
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

/**
 * `claude -p`를 한 번 불러 JSON 응답을 받는다. 프롬프트는 `<paths.prompts>/<작업>.md` 내용 + 요청 본문을 stdin으로 보낸다.
 * CLI 출력 `{ is_error, result }`의 result(문자열, ```json 울타리가 있으면 한 겹 벗김)를 JSON으로 읽고 validate로 확인한다. 실패는 모두 던진다.
 */
export async function runClaudeJson<T>(
    task: JobModuleName,
    userPrompt: string,
    validateResult: (value: unknown) => value is T,
    options: { env?: Env; config?: ClaudeConfig } = {}
): Promise<T> {
    const env = options.env ?? getEnv();
    const config = options.config ?? loadClaudeConfig();
    const token = env.tokens.claudeCodeOauthToken;
    if (token === null) throw new Error('Claude 토큰이 없습니다(token-info.json)');

    const promptFile = readFileSync(resolve(process.cwd(), env.paths.prompts, `${task}.md`), 'utf8');
    const stdout = await run(env, config, [...config.args, '--model', config.tasks[task].model], `${promptFile}\n\n${userPrompt}`, token);

    let outer: unknown;
    try {
        outer = JSON.parse(stdout);
    } catch {
        throw new Error('claude CLI 출력이 JSON이 아닙니다');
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
