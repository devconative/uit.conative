import type { JobModuleName } from '../../../interfaces';

/** 작업 등록표. schedule.json의 module 이름이 여기 있어야 스케줄러가 시작한다. Task 4·5가 lol-patch·maple-sunday를 등록한다. */
export const JOB_MODULES: Partial<Record<JobModuleName, () => Promise<void>>> = {};
