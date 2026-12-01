import type { JobStatus, StatusData } from '../../../interfaces';
import { errorMessage } from '../../scheduler';
import { readData, writeData } from '../../store';

/**
 * 작업 한 번의 결과를 status.json에 적는다(잠금 안에서 부를 것). 성공이면 lastSuccessAt만 갱신하고
 * lastErrorAt·lastError는 그대로 둔다(마지막 실패 기록 보존 — 현재 상태는 두 시각을 비교). 실패면 lastErrorAt·lastError를 갱신한다.
 */
export function recordStatus(source: string, error?: unknown, dir?: string): void {
    const status = readData<StatusData>('status', dir) ?? { jobs: {} };
    const now = new Date().toISOString();
    const previous: JobStatus = status.jobs[source] ?? { lastRunAt: now, lastSuccessAt: null, lastErrorAt: null, lastError: null };
    status.jobs[source] =
        error === undefined
            ? { ...previous, lastRunAt: now, lastSuccessAt: now }
            : { ...previous, lastRunAt: now, lastErrorAt: now, lastError: errorMessage(error) };
    writeData('status', status, dir);
}
