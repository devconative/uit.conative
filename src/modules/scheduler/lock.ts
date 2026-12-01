import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { getEnv } from '../env';
import { loadSchedule } from './config';

export interface LockOptions {
    dir?: string;
    retryMs?: number;
    maxWaitMs?: number;
}

const LOCK_NAME = '.scheduler.lock';

function isAlive(pid: number): boolean {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return (error as NodeJS.ErrnoException).code !== 'ESRCH';
    }
}

function holderPid(file: string): number | null {
    try {
        const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
        const pid = (parsed as { pid?: unknown }).pid;
        return typeof pid === 'number' ? pid : null;
    } catch {
        return null;
    }
}

function tryAcquire(file: string): boolean {
    try {
        writeFileSync(file, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), { flag: 'wx' });
        return true;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        const pid = holderPid(file);
        if (pid !== null && !isAlive(pid)) {
            unlinkSync(file);
            return tryAcquire(file);
        }
        return false;
    }
}

/** 데이터 폴더의 잠금 파일(pid·시각)로 프로세스 간 직렬화한다. 죽은 pid의 잠금은 회수하고, maxWaitMs를 넘기면 던진다. */
export async function withLock<T>(fn: () => Promise<T>, options: LockOptions = {}): Promise<T> {
    const dir = resolve(process.cwd(), options.dir ?? getEnv().paths.data);
    const { retryMs, maxWaitMs } = options.retryMs !== undefined && options.maxWaitMs !== undefined ? (options as Required<LockOptions>) : loadSchedule().lock;
    mkdirSync(dir, { recursive: true });
    const file = join(dir, LOCK_NAME);
    const deadline = Date.now() + maxWaitMs;
    while (!tryAcquire(file)) {
        if (Date.now() >= deadline) throw new Error(`잠금을 ${maxWaitMs}ms 안에 얻지 못했습니다`);
        await new Promise((r) => setTimeout(r, retryMs));
    }
    try {
        return await fn();
    } finally {
        unlinkSync(file);
    }
}
