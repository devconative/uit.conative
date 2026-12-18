import { useEffect, useState } from 'react';
import type {
    DnfCharacterResponse,
    DnfSearchResponse,
    DnfServersResponse,
    DnfUnavailableReason,
    JobStatus,
    LolPatchData,
    MapleSundayResponse,
    StatusData
} from '@interfaces';

const LOL_PATCH_PATH = '/api/lol/patch';
const LOL_PATCH_PREVIOUS_PATH = '/api/lol/patch/previous';
const MAPLE_SUNDAY_PATH = '/api/maple/sunday';
const STATUS_PATH = '/api/status';
const DDRAGON_BASE_URL = 'https://ddragon.leagueoflegends.com';

export type Loadable<T> = { state: 'loading' } | { state: 'error' } | { state: 'ready'; data: T };

async function getJson<T>(path: string): Promise<T> {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`${path} ${res.status}`);
    return (await res.json()) as T;
}

function useApi<T>(path: string): Loadable<T> {
    const [result, setResult] = useState<Loadable<T>>({ state: 'loading' });
    useEffect(() => {
        let cancelled = false;
        getJson<T>(path).then(
            (data) => !cancelled && setResult({ state: 'ready', data }),
            () => !cancelled && setResult({ state: 'error' })
        );
        return () => {
            cancelled = true;
        };
    }, [path]);
    return result;
}

export const useLolPatch = () => useApi<LolPatchData>(LOL_PATCH_PATH);
export const useLolPatchPrevious = () => useApi<LolPatchData>(LOL_PATCH_PREVIOUS_PATH);
export const useMapleSunday = () => useApi<MapleSundayResponse>(MAPLE_SUNDAY_PATH);

let statusRequest: Promise<StatusData | null> | null = null;

/** 작업 상태. 페이지당 한 번만 받고, 받지 못하면 null(신선도 줄만 생략). */
function loadStatus(): Promise<StatusData | null> {
    statusRequest ??= getJson<StatusData>(STATUS_PATH).catch(() => null);
    return statusRequest;
}

export function useJobStatus(job: string): JobStatus | null {
    const [status, setStatus] = useState<JobStatus | null>(null);
    useEffect(() => {
        let cancelled = false;
        void loadStatus().then((data) => !cancelled && setStatus(data?.jobs[job] ?? null));
        return () => {
            cancelled = true;
        };
    }, [job]);
    return status;
}

let ddragonVersion: Promise<string> | null = null;

/** Data Dragon 최신 버전(아이콘 URL에 필요). 페이지당 한 번만 받는다. */
function latestDdragonVersion(): Promise<string> {
    ddragonVersion ??= getJson<string[]>(`${DDRAGON_BASE_URL}/api/versions.json`).then((versions) => versions[0]!);
    return ddragonVersion;
}

export type IconKind = 'champion' | 'item';

/** 아이콘 URL. 버전을 못 받으면 null(이름만 보인다). */
export function useIconUrl(kind: IconKind, key: string | null): string | null {
    const [version, setVersion] = useState<string | null>(null);
    useEffect(() => {
        if (key === null) return;
        let cancelled = false;
        latestDdragonVersion().then(
            (v) => !cancelled && setVersion(v),
            () => undefined
        );
        return () => {
            cancelled = true;
        };
    }, [key]);
    return key !== null && version !== null ? `${DDRAGON_BASE_URL}/cdn/${version}/img/${kind}/${key}.png` : null;
}

export type DnfLoadable<T> =
    { state: 'idle' } | { state: 'loading' } | { state: 'error'; status: number; reason: DnfUnavailableReason | null } | { state: 'ready'; data: T };

async function getDnfJson<T>(path: string): Promise<T> {
    const res = await fetch(path);
    if (res.ok) return (await res.json()) as T;
    const body = (await res.json().catch(() => null)) as { reason?: DnfUnavailableReason } | null;
    throw { status: res.status, reason: body?.reason ?? null };
}

/** 던파 조회. path가 null이면 요청하지 않는다(idle). 오류는 상태 코드와 503 reason을 함께 돌려준다. */
function useDnfApi<T>(path: string | null): DnfLoadable<T> {
    const [result, setResult] = useState<DnfLoadable<T>>({ state: path === null ? 'idle' : 'loading' });
    useEffect(() => {
        if (path === null) {
            setResult({ state: 'idle' });
            return;
        }
        let cancelled = false;
        setResult({ state: 'loading' });
        getDnfJson<T>(path).then(
            (data) => !cancelled && setResult({ state: 'ready', data }),
            (error: unknown) => {
                if (cancelled) return;
                const e = error as { status?: number; reason?: DnfUnavailableReason | null };
                setResult({ state: 'error', status: e.status ?? 0, reason: e.reason ?? null });
            }
        );
        return () => {
            cancelled = true;
        };
    }, [path]);
    return result;
}

export const useDnfServers = () => useDnfApi<DnfServersResponse>('/api/dnf/servers');

export function useDnfSearch(name: string | null, server: string) {
    const path = name === null ? null : `/api/dnf/search?name=${encodeURIComponent(name)}&server=${encodeURIComponent(server)}`;
    return useDnfApi<DnfSearchResponse>(path);
}

export const useDnfCharacter = (serverId: string, characterId: string) =>
    useDnfApi<DnfCharacterResponse>(`/api/dnf/characters/${encodeURIComponent(serverId)}/${encodeURIComponent(characterId)}`);
