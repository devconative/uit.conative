export interface Env {
    server: { nodeEnv: string; port: number };
    paths: { data: string; public: string; prompts: string };
    ai: { claudeBin: string; timeoutMs: number };
    logging: { level: string; access: boolean };
    http: { timeoutMs: number; userAgent: string };
    tokens: { claudeCodeOauthToken: string | null };
    nexon: { apiKey: string | null };
}

export interface LoadEnvOptions {
    runtime?: string;
    runtimeBase?: string;
}

export type DataName = 'lol-patch' | 'maple-sunday' | 'status';

export interface JobStatus {
    lastRunAt: string;
    lastSuccessAt: string | null;
    lastErrorAt: string | null;
    lastError: string | null;
}

export interface StatusData {
    jobs: Record<string, JobStatus>;
}

export type JobModuleName = 'lol-patch' | 'maple-sunday';

export interface JobDef {
    name: string;
    module: string;
    intervalMin: number;
}

export interface ScheduleConfig {
    timeZone: string;
    lock: { retryMs: number; maxWaitMs: number; heartbeatMs: number; staleMs: number };
    jobs: JobDef[];
}

export interface ClaudeConfig {
    args: string[];
    logChars: { stderr: number; cliError: number };
    tasks: Record<JobModuleName, { model: string }>;
}

/** `config/lol.json`. 라벨(첫 `:` 앞)에 이 문구가 들어 있으면 값이 줄어드는 것이 상향이다. */
export interface LolRules {
    lowerIsBetter: string[];
}

export type LineDirection = 'up' | 'down' | 'mixed';
export type ChampionVerdict = 'buff' | 'nerf';

export interface PatchListItem {
    title: string;
    url: string;
    publishedAt: string;
}

export interface RawChampion {
    name: string;
    context: string;
    changes: string[];
}

export interface PatchArticle {
    version: string;
    title: string;
    publishedAt: string;
    champions: RawChampion[];
}
