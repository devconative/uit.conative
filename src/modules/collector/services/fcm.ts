import { createSign } from 'node:crypto';
import type { Env, PushSecret } from '../../../interfaces';

// FCM HTTP v1 프로토콜 상수(설정으로 바꿀 값이 아님). 인증 = 서비스 계정 JWT(RS256) → OAuth 액세스 토큰 교환.
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const JWT_LIFETIME_SEC = 3600;

export interface PushMessage {
    title: string;
    body: string;
    /** FCM data 값은 문자열만 허용 */
    data: Record<string, string>;
}

/**
 * FCM 단계의 모든 실패. 메시지는 고정 문구(단계 + HTTP 코드)뿐이다: `/api/status`로 공개되므로 키·projectId(전송 URL에 들어 있음)·응답 본문·
 * 원문 오류(키 조각이 섞일 수 있음)를 싣지 않는다.
 */
export class FcmError extends Error {}

const base64url = (value: string | Buffer): string => Buffer.from(value).toString('base64url');

export function createJwt(secret: PushSecret, now: Date): string {
    const iat = Math.floor(now.getTime() / 1000);
    const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claims = base64url(JSON.stringify({ iss: secret.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + JWT_LIFETIME_SEC }));
    try {
        const signature = createSign('RSA-SHA256').update(`${header}.${claims}`).sign(secret.privateKey);
        return `${header}.${claims}.${base64url(signature)}`;
    } catch {
        throw new FcmError('FCM 서명 실패(privateKey 형식 확인)');
    }
}

/** 요청을 보내고 2xx가 아니면 단계와 HTTP 코드만 담아 던진다. 네트워크·timeout 실패도 원문 없이 고정 문구로 바꾼다. */
async function request(stage: string, url: string, init: RequestInit, http: Env['http']): Promise<Response> {
    let response: Response;
    try {
        response = await fetch(url, { ...init, signal: AbortSignal.timeout(http.timeoutMs) });
    } catch {
        throw new FcmError(`${stage} 실패(네트워크·timeout)`);
    }
    if (!response.ok) throw new FcmError(`${stage} 실패 (HTTP ${response.status})`);
    return response;
}

async function getAccessToken(secret: PushSecret, now: Date, http: Env['http']): Promise<string> {
    const body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: createJwt(secret, now) }).toString();
    const response = await request(
        'FCM 토큰 교환',
        TOKEN_URL,
        { method: 'POST', headers: { 'user-agent': http.userAgent, 'content-type': 'application/x-www-form-urlencoded' }, body },
        http
    );
    let accessToken: unknown;
    try {
        accessToken = ((await response.json()) as { access_token?: unknown }).access_token;
    } catch {
        throw new FcmError('FCM 토큰 응답 형식 오류');
    }
    if (typeof accessToken !== 'string' || accessToken === '') throw new FcmError('FCM 토큰 응답 형식 오류');
    return accessToken;
}

/**
 * 주제로 알림 하나를 보낸다. 토큰 교환은 매번 새로 하고(공지당 한 번이라 캐시하지 않음), **전송은 재시도하지 않는다**:
 * 응답을 못 받은 채 다시 보내면 같은 알림이 두 번 갈 수 있어, 실패는 그대로 던지고 다음 실행이 다시 시도한다.
 */
export async function sendToTopic(secret: PushSecret, topic: string, message: PushMessage, http: Env['http'], now: Date = new Date()): Promise<void> {
    const accessToken = await getAccessToken(secret, now, http);
    await request(
        'FCM 전송',
        `https://fcm.googleapis.com/v1/projects/${secret.projectId}/messages:send`,
        {
            method: 'POST',
            headers: { 'user-agent': http.userAgent, 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
            body: JSON.stringify({ message: { topic, notification: { title: message.title, body: message.body }, data: message.data } })
        },
        http
    );
}
