import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEnv } from '../modules/env';
import type { Env } from '../interfaces';

/** 테스트용 Env: 데이터 폴더는 임시 폴더. `withPublic`이면 정적 파일용 임시 폴더에 `index.html`·`app.js`도 만든다. */
export function testEnv(options: { withPublic?: boolean } = {}): Env {
    const env = loadEnv({ runtimeBase: 'config/runtime.test.json' });
    env.paths.data = mkdtempSync(join(tmpdir(), 'uit-data-'));
    if (options.withPublic === true) {
        env.paths.public = mkdtempSync(join(tmpdir(), 'uit-public-'));
        writeFileSync(join(env.paths.public, 'index.html'), '<!doctype html><title>uit</title>');
        writeFileSync(join(env.paths.public, 'app.js'), 'console.log(1)');
    }
    return env;
}
