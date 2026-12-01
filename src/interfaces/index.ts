export interface Env {
    server: { nodeEnv: string; port: number };
    paths: { data: string; public: string; prompts: string };
    ai: { claudeBin: string; timeoutMs: number };
    logging: { level: string; access: boolean };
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
