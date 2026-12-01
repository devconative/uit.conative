import type { JobDef } from '../../interfaces';

export interface SchedulerDeps {
    jobs: JobDef[];
    run: (name: string) => Promise<void>;
    now: () => number;
    timeZone: string;
}

export function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

/** 스케줄러 로그: `시각 [작업] 내용` 평문, 실패는 stderr. */
export function logJob(deps: Pick<SchedulerDeps, 'now' | 'timeZone'>, name: string, message: string, failed = false): void {
    const time = new Date(deps.now()).toLocaleString('sv-SE', { timeZone: deps.timeZone });
    (failed ? console.error : console.log)(`${time} [${name}] ${message}`);
}

/** 시작하면 작업마다 한 번 바로 돌고 intervalMin마다 반복한다. 같은 작업이 아직 도는 중이면 그 틱은 건너뛴다. */
export class Scheduler {
    private timers: NodeJS.Timeout[] = [];
    private running = new Set<string>();

    constructor(private deps: SchedulerDeps) {}

    start(): void {
        for (const job of this.deps.jobs) {
            void this.tick(job);
            this.timers.push(setInterval(() => void this.tick(job), job.intervalMin * 60_000));
        }
    }

    stop(): void {
        this.timers.forEach(clearInterval);
        this.timers = [];
    }

    private async tick(job: JobDef): Promise<void> {
        if (this.running.has(job.name)) {
            logJob(this.deps, job.name, '이전 실행이 아직 끝나지 않아 이번 차례를 건너뜁니다');
            return;
        }
        this.running.add(job.name);
        try {
            await this.deps.run(job.name);
        } catch (error) {
            logJob(this.deps, job.name, `실패: ${errorMessage(error)}`, true);
        } finally {
            this.running.delete(job.name);
        }
    }
}
