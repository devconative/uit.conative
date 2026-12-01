import { releaseHeldLock, withLock } from '../modules/scheduler/lock';
import { loadSchedule } from '../modules/scheduler/config';
import { Scheduler, errorMessage, logJob } from '../modules/scheduler';
import { JOB_MODULES } from '../modules/collector/jobs';
import { recordStatus } from '../modules/collector/services/status';
import type { JobModuleName } from '../interfaces';

const schedule = loadSchedule();
const clock = { now: Date.now, timeZone: schedule.timeZone };

for (const job of schedule.jobs) {
    if (!(job.module in JOB_MODULES)) {
        console.error(`schedule.json: 작업 ${job.name}의 module ${job.module}이 등록되어 있지 않습니다`);
        process.exit(1);
    }
}

/** 잠금 안에서 작업을 한 번 돌리고 성공·실패를 status.json에 적는다. 실패는 다시 던진다. */
async function runJob(name: string): Promise<void> {
    const job = schedule.jobs.find((j) => j.name === name);
    if (!job) throw new Error(`모르는 작업: ${name}`);
    const module = JOB_MODULES[job.module as JobModuleName];
    if (!module) throw new Error(`등록되지 않은 module: ${job.module}`);
    await withLock(async () => {
        try {
            await module();
            recordStatus(name);
        } catch (error) {
            recordStatus(name, error);
            throw error;
        }
    });
    logJob(clock, name, '완료');
}

const [command, target] = process.argv.slice(2);
if (command === 'run') {
    if (!target) {
        console.error('사용법: scheduler run <작업>  (로컬 개발: npx tsx bin/scheduler.ts run <작업>, 컨테이너: node dist/bin/scheduler.js run <작업>)');
        process.exit(1);
    }
    runJob(target).catch((error: unknown) => {
        logJob(clock, target, `실패: ${errorMessage(error)}`, true);
        process.exit(1);
    });
} else {
    const scheduler = new Scheduler({ jobs: schedule.jobs, run: runJob, ...clock });
    scheduler.start();
    // docker stop(SIGTERM)·Ctrl+C: 타이머를 멈추고 쥐고 있던 잠금을 풀어 다음 실행이 기다리지 않게 한다.
    for (const signal of ['SIGTERM', 'SIGINT'] as const) {
        process.on(signal, () => {
            scheduler.stop();
            releaseHeldLock();
            process.exit(0);
        });
    }
}
