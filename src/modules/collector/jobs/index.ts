import type { JobModuleName } from '../../../interfaces';
import { lolPatchJob } from './lol-patch';
import { mapleSundayJob } from './maple-sunday';

/** 작업 등록표. schedule.json의 module 이름이 여기 있어야 스케줄러가 시작한다. */
export const JOB_MODULES: Partial<Record<JobModuleName, () => Promise<void>>> = {
    'lol-patch': lolPatchJob,
    'maple-sunday': mapleSundayJob
};
