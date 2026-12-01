import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadSchedule } from '../modules/scheduler/config';

function tempJson(value: unknown): string {
    const file = join(mkdtempSync(join(tmpdir(), 'uit-sched-')), 'schedule.json');
    writeFileSync(file, JSON.stringify(value));
    return file;
}

const valid = {
    timeZone: 'Asia/Seoul',
    lock: { retryMs: 5000, maxWaitMs: 3600000, heartbeatMs: 30000, staleMs: 600000 },
    jobs: [{ name: 'lol-patch', module: 'lol-patch', intervalMin: 180 }]
};

describe('loadSchedule', () => {
    it('운영 schedule.json을 읽는다', () => {
        const schedule = loadSchedule();
        expect(schedule.jobs.map((j) => j.name)).toEqual(['lol-patch', 'maple-sunday']);
    });

    it('빠진 키·모르는 키는 던진다', () => {
        expect(() => loadSchedule(tempJson({ ...valid, lock: { retryMs: 1 } }))).toThrow(/maxWaitMs/);
        expect(() => loadSchedule(tempJson({ ...valid, lock: { ...valid.lock, staleMs: 30000 } }))).toThrow(/staleMs/);
        expect(() => loadSchedule(tempJson({ ...valid, extra: 1 }))).toThrow(/모르는 키 extra/);
        expect(() => loadSchedule(tempJson({ ...valid, jobs: [{ name: 'x', module: 'x' }] }))).toThrow(/intervalMin/);
        expect(() => loadSchedule(tempJson({ ...valid, jobs: [{ name: 'x', module: 'x', intervalMin: 1, z: 1 }] }))).toThrow(/모르는 키 z/);
    });
});
