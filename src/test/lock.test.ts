import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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

    it('죽은 pid의 잠금은 회수한다', async () => {
        const dir = tempDir();
        await withLock(async () => undefined, { dir, ...fast });
        const child = spawnSync(process.execPath, ['-e', '']);
        writeFileSync(join(dir, '.scheduler.lock'), JSON.stringify({ pid: child.pid, at: new Date().toISOString() }));
        expect(await withLock(async () => 'ok', { dir, ...fast })).toBe('ok');
    });

    it('살아 있는 잠금이 maxWaitMs를 넘기면 던진다', async () => {
        const dir = tempDir();
        const holder = withLock(() => sleep(300), { dir, ...fast });
        await sleep(20);
        await expect(withLock(async () => undefined, { dir, retryMs: 10, maxWaitMs: 60 })).rejects.toThrow(/잠금/);
        await holder;
    });
});
