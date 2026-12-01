import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatusData } from '../interfaces';
import { recordStatus } from '../modules/collector/services/status';
import { readData } from '../modules/store';

describe('recordStatus', () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'uit-status-')), 'data');
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('성공은 lastRunAt·lastSuccessAt, 실패는 lastErrorAt·lastError를 쓰고 성공은 마지막 오류를 보존한다', () => {
        vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
        recordStatus('job', new Error('나쁨'), dir);
        let job = readData<StatusData>('status', dir)?.jobs.job;
        expect(job).toEqual({ lastRunAt: '2026-12-01T00:00:00.000Z', lastSuccessAt: null, lastErrorAt: '2026-12-01T00:00:00.000Z', lastError: '나쁨' });

        vi.setSystemTime(new Date('2026-12-01T01:00:00Z'));
        recordStatus('job', undefined, dir);
        recordStatus('other', undefined, dir);
        const status = readData<StatusData>('status', dir);
        job = status?.jobs.job;
        expect(job).toEqual({
            lastRunAt: '2026-12-01T01:00:00.000Z',
            lastSuccessAt: '2026-12-01T01:00:00.000Z',
            lastErrorAt: '2026-12-01T00:00:00.000Z',
            lastError: '나쁨'
        });
        expect(Object.keys(status?.jobs ?? {})).toEqual(['job', 'other']);
    });
});
