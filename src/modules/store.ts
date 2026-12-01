import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DataName } from '../interfaces';
import { getEnv } from './env';

function dataFile(name: DataName, dir: string): string {
    return join(resolve(process.cwd(), dir), `${name}.json`);
}

/** 데이터 폴더는 기본이 설정의 paths.data이고, 테스트는 임시 폴더를 넘긴다. 파일이 없으면 null. */
export function readData<T>(name: DataName, dir: string = getEnv().paths.data): T | null {
    const file = dataFile(name, dir);
    return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : null;
}

/** 같은 폴더의 임시 파일에 쓴 뒤 rename으로 교체한다(읽는 쪽이 반쯤 쓴 파일을 보지 않음). */
export function writeData<T>(name: DataName, value: T, dir: string = getEnv().paths.data): void {
    mkdirSync(resolve(process.cwd(), dir), { recursive: true });
    const file = dataFile(name, dir);
    const temp = `${file}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify(value, null, 2));
    renameSync(temp, file);
}
