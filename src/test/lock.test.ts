import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withLock } from '../modules/scheduler/lock';

const fast = { retryMs: 10, maxWaitMs: 2000 };
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const tempDir = (): string => join(mkdtempSync(join(tmpdir(), 'uit-lock-')), 'data');

describe('withLock', () => {
    it('데이터 폴더가 없으면 만들고, 잠금 파일에 pid·시각을 쓰고, 끝나면 지운다', async () => {
        const dir = tempDir();
        const value = await withLock(
            async () => {
                const lock = JSON.parse(readFileSync(join(dir, '.scheduler.lock'), 'utf8')) as { pid: number; at: string };
                expect(lock.pid).toBe(process.pid);
                expect(typeof lock.at).toBe('string');
                return 7;
            },
            { dir, ...fast }
        );
        expect(value).toBe(7);
        expect(existsSync(join(dir, '.scheduler.lock'))).toBe(false);
    });

    it('두 번째는 첫 번째가 끝난 뒤에 실행된다', async () => {
        const dir = tempDir();
        const events: string[] = [];
        const first = withLock(
            async () => {
                events.push('1 start');
                await sleep(100);
                events.push('1 end');
            },
            { dir, ...fast }
        );
        await sleep(20);
        const second = withLock(async () => void events.push('2 start'), { dir, ...fast });
        await Promise.all([first, second]);
        expect(events).toEqual(['1 start', '1 end', '2 start']);
    });

    it('fn이 던져도 잠금을 푼다', async () => {
        const dir = tempDir();
        await expect(withLock(async () => Promise.reject(new Error('boom')), { dir, ...fast })).rejects.toThrow('boom');
        expect(existsSync(join(dir, '.scheduler.lock'))).toBe(false);
    });

    const lockFile = (dir: string): string => join(dir, '.scheduler.lock');
    const age = (file: string, ms: number): void => utimesSync(file, new Date(Date.now() - ms), new Date(Date.now() - ms));
    const stale = { ...fast, heartbeatMs: 20, staleMs: 200 };

    it('mtime이 오래된 잠금은 pid가 이 프로세스여도 회수한다', async () => {
        const dir = tempDir();
        await withLock(async () => undefined, { dir, ...stale });
        writeFileSync(lockFile(dir), JSON.stringify({ pid: process.pid, hostname: 'x', at: 'old' }));
        age(lockFile(dir), 5000);
        expect(await withLock(async () => 'ok', { dir, ...stale })).toBe('ok');
    });

    it('깨졌거나 빈 잠금 파일도 오래됐으면 회수한다', async () => {
        const dir = tempDir();
        await withLock(async () => undefined, { dir, ...stale });
        writeFileSync(lockFile(dir), '');
        age(lockFile(dir), 5000);
        expect(await withLock(async () => 'ok', { dir, ...stale })).toBe('ok');
    });

    it('신선한 잠금은 pid가 없는 프로세스여도 회수하지 않는다', async () => {
        const dir = tempDir();
        await withLock(async () => undefined, { dir, ...stale });
        const dead = spawnSync(process.execPath, ['-e', '']).pid;
        writeFileSync(lockFile(dir), JSON.stringify({ pid: dead, hostname: 'x', at: 'now' }));
        await expect(withLock(async () => undefined, { dir, retryMs: 10, maxWaitMs: 60, heartbeatMs: 20, staleMs: 5000 })).rejects.toThrow(/잠금/);
        expect(existsSync(lockFile(dir))).toBe(true);
    });

    it('heartbeat가 오래 걸리는 작업의 잠금을 신선하게 유지한다', async () => {
        const dir = tempDir();
        const holder = withLock(() => sleep(500), { dir, ...stale });
        await sleep(20);
        await expect(withLock(async () => undefined, { dir, retryMs: 10, maxWaitMs: 350, heartbeatMs: 20, staleMs: 200 })).rejects.toThrow(/잠금/);
        await holder;
    });

    it('살아 있는 잠금이 maxWaitMs를 넘기면 던진다', async () => {
        const dir = tempDir();
        const holder = withLock(() => sleep(300), { dir, ...fast });
        await sleep(20);
        await expect(withLock(async () => undefined, { dir, retryMs: 10, maxWaitMs: 60 })).rejects.toThrow(/잠금/);
        await holder;
    });
});
