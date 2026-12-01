import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Scheduler } from '../modules/scheduler';

const jobs = [
    { name: 'a', module: 'a', intervalMin: 10 },
    { name: 'b', module: 'b', intervalMin: 30 }
];

function deferred(): { promise: Promise<void>; resolve: () => void } {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => (resolve = r));
    return { promise, resolve };
}

describe('Scheduler', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(console, 'log').mockImplementation(() => undefined);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('시작하면 한 번 바로 돌고, intervalMin마다 다시 돈다', async () => {
        const run = vi.fn<(name: string) => Promise<void>>(async () => undefined);
        const scheduler = new Scheduler({ jobs, run, now: Date.now, timeZone: 'Asia/Seoul' });
        scheduler.start();
        expect(run.mock.calls.map((c) => c[0])).toEqual(['a', 'b']);
        await vi.advanceTimersByTimeAsync(10 * 60_000);
        expect(run.mock.calls.filter((c) => c[0] === 'a')).toHaveLength(2);
        expect(run.mock.calls.filter((c) => c[0] === 'b')).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(20 * 60_000);
        expect(run.mock.calls.filter((c) => c[0] === 'a')).toHaveLength(4);
        expect(run.mock.calls.filter((c) => c[0] === 'b')).toHaveLength(2);
        scheduler.stop();
    });

    it('같은 작업이 아직 도는 중이면 그 틱을 건너뛴다', async () => {
        const gate = deferred();
        const run = vi.fn<(name: string) => Promise<void>>(() => gate.promise);
        const scheduler = new Scheduler({ jobs: [jobs[0]!], run, now: Date.now, timeZone: 'Asia/Seoul' });
        scheduler.start();
        await vi.advanceTimersByTimeAsync(30 * 60_000);
        expect(run).toHaveBeenCalledTimes(1);
        gate.resolve();
        await vi.advanceTimersByTimeAsync(10 * 60_000);
        expect(run).toHaveBeenCalledTimes(2);
        scheduler.stop();
    });

    it('작업이 실패해도 다음 틱에 다시 돈다', async () => {
        const run = vi.fn<(name: string) => Promise<void>>(async () => {
            throw new Error('실패');
        });
        const scheduler = new Scheduler({ jobs: [jobs[0]!], run, now: Date.now, timeZone: 'Asia/Seoul' });
        scheduler.start();
        await vi.advanceTimersByTimeAsync(10 * 60_000);
        expect(run).toHaveBeenCalledTimes(2);
        expect(console.error).toHaveBeenCalled();
        scheduler.stop();
    });

    it('stop 하면 더 돌지 않는다', async () => {
        const run = vi.fn<(name: string) => Promise<void>>(async () => undefined);
        const scheduler = new Scheduler({ jobs: [jobs[0]!], run, now: Date.now, timeZone: 'Asia/Seoul' });
        scheduler.start();
        scheduler.stop();
        await vi.advanceTimersByTimeAsync(60 * 60_000);
        expect(run).toHaveBeenCalledTimes(1);
    });
});
