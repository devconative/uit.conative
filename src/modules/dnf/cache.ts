/**
 * 메모리 TTL 캐시. 약관상 결과 데이터를 디스크에 저장·재배포할 수 없어 파일로 내리지 않는다.
 * 항목 수는 maxEntries로 막고, 넘치면 만료된 것부터 지우고 그래도 넘치면 가장 오래 들어온 것을 지운다.
 */
export class TtlCache {
    private readonly entries = new Map<string, { value: unknown; expiresAt: number }>();

    constructor(private readonly maxEntries: number) {}

    get<T>(key: string): T | undefined {
        const entry = this.entries.get(key);
        if (entry === undefined) return undefined;
        if (entry.expiresAt <= Date.now()) {
            this.entries.delete(key);
            return undefined;
        }
        return entry.value as T;
    }

    set(key: string, value: unknown, ttlSec: number): void {
        this.entries.delete(key);
        if (this.entries.size >= this.maxEntries) {
            const now = Date.now();
            for (const [k, entry] of this.entries) if (entry.expiresAt <= now) this.entries.delete(k);
        }
        while (this.entries.size >= this.maxEntries) {
            const oldest = this.entries.keys().next();
            if (oldest.done === true) break;
            this.entries.delete(oldest.value);
        }
        this.entries.set(key, { value, expiresAt: Date.now() + ttlSec * 1000 });
    }

    get size(): number {
        return this.entries.size;
    }
}
