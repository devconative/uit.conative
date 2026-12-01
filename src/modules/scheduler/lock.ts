import { randomBytes } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join, resolve } from 'node:path';
import { getEnv } from '../env';
import { loadSchedule } from './config';

export interface LockOptions {
    dir?: string;
    retryMs?: number;
    maxWaitMs?: number;
    heartbeatMs?: number;
    staleMs?: number;
}

const LOCK_NAME = '.scheduler.lock';

/** 이 프로세스가 지금 쥐고 있는 잠금(SIGTERM 때 풀기 위해). 같은 프로세스의 withLock은 파일로 직렬화되므로 최대 하나. */
let held: { file: string; token: string } | null = null;

function isOurs(file: string, token: string): boolean {
    try {
        return (JSON.parse(readFileSync(file, 'utf8')) as { token?: unknown }).token === token;
    } catch {
        return false;
    }
}

function release(file: string, token: string): void {
    if (isOurs(file, token)) unlinkSync(file);
    if (held?.token === token) held = null;
}

/** 종료 신호 때 이 프로세스의 잠금이 남아 있으면 지운다(남의 잠금은 건드리지 않음). */
export function releaseHeldLock(): void {
    if (held) release(held.file, held.token);
}

function mtimeMs(file: string): number | null {
    try {
        return statSync(file).mtimeMs;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
    }
}

/**
 * 잠금은 lease다: 쥔 쪽이 heartbeatMs마다 파일 mtime을 갱신하고, mtime이 staleMs보다 오래되면 주인이 죽은 것으로 본다
 * (pid·호스트·내용은 보지 않음 — 컨테이너 재시작 때 pid 재사용, 다른 컨테이너의 pid 공간 때문에 pid 확인은 믿을 수 없음).
 * 오래된 잠금은 rename으로 먼저 치워 두고 확인한 뒤 지운다: 그 사이 다른 프로세스가 새로 만든 잠금이었다면 되돌린다(두 대기자가 서로의 새 잠금을 지우는 경쟁 방지).
 */
function tryAcquire(file: string, staleMs: number, token: string): boolean {
    try {
        writeFileSync(file, JSON.stringify({ pid: process.pid, hostname: hostname(), at: new Date().toISOString(), token }), { flag: 'wx' });
        return true;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    const mtime = mtimeMs(file);
    if (mtime === null) return tryAcquire(file, staleMs, token);
    if (Date.now() - mtime <= staleMs) return false;

    const aside = `${file}.stale.${process.pid}.${randomBytes(4).toString('hex')}`;
    try {
        renameSync(file, aside);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return tryAcquire(file, staleMs, token);
        throw error;
    }
    if (Date.now() - (mtimeMs(aside) ?? 0) > staleMs) {
        unlinkSync(aside);
        return tryAcquire(file, staleMs, token);
    }
    // 치우는 사이에 다른 프로세스가 새로 만든(신선한) 잠금이었다: 되돌린다. 그새 또 만들어졌으면(EEXIST) 그대로 둔다.
    try {
        linkSync(aside, file);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    unlinkSync(aside);
    return false;
}

/** 데이터 폴더의 잠금 파일로 프로세스 간 직렬화한다. maxWaitMs 안에 못 얻으면 던진다. */
export async function withLock<T>(fn: () => Promise<T>, options: LockOptions = {}): Promise<T> {
    const lock = { ...loadSchedule().lock, ...options };
    const dir = resolve(process.cwd(), options.dir ?? getEnv().paths.data);
    mkdirSync(dir, { recursive: true });
    const file = join(dir, LOCK_NAME);
    const token = randomBytes(8).toString('hex');
    const deadline = Date.now() + lock.maxWaitMs;
    while (!tryAcquire(file, lock.staleMs, token)) {
        if (Date.now() >= deadline) throw new Error(`잠금을 ${lock.maxWaitMs}ms 안에 얻지 못했습니다`);
        await new Promise((r) => setTimeout(r, lock.retryMs));
    }
    held = { file, token };
    const heartbeat = setInterval(() => {
        // 프로세스가 staleMs 넘게 멈췄다 깨어나 잠금을 뺏긴 경우 파일이 없을 수 있다. 타이머에서 던지면 프로세스가 죽으므로 기록만 한다.
        try {
            const now = new Date();
            utimesSync(file, now, now);
        } catch (error) {
            console.error(`[잠금] heartbeat 실패: ${(error as Error).message}`);
        }
    }, lock.heartbeatMs);
    heartbeat.unref();
    try {
        return await fn();
    } finally {
        clearInterval(heartbeat);
        release(file, token);
    }
}
