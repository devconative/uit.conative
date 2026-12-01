import type { ScheduleConfig } from '../../interfaces';
import { readJson, validate, type Shape } from '../env';

const SCHEDULE_FILE = 'config/schedule.json';
const SCHEDULE_SHAPE: Shape = { timeZone: 'string', lock: { retryMs: 'number', maxWaitMs: 'number', heartbeatMs: 'number', staleMs: 'number' }, jobs: 'array' };
const JOB_SHAPE: Shape = { name: 'string', module: 'string', intervalMin: 'number' };

export function loadSchedule(file: string = SCHEDULE_FILE): ScheduleConfig {
    const schedule = readJson(file);
    validate(schedule, SCHEDULE_SHAPE, file);
    (schedule.jobs as unknown[]).forEach((job, index) => validate(job, JOB_SHAPE, `${file}.jobs[${index}]`));
    const { lock } = schedule as unknown as ScheduleConfig;
    if (lock.staleMs <= lock.heartbeatMs) throw new Error(`${file}.lock: staleMs는 heartbeatMs보다 커야 합니다`);
    return schedule as unknown as ScheduleConfig;
}
