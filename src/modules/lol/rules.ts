import type { LolConfig } from '../../interfaces';
import { readJson, validate, type Shape } from '../env';

const LOL_FILE = 'config/lol.json';
const LOL_SHAPE: Shape = {
    lowerIsBetter: 'string[]',
    ambiguousWords: 'string[]',
    patchListUrl: 'string',
    patchUrlPattern: 'string',
    ddragonBaseUrl: 'string',
    ddragonItemMapId: 'string',
    maxClaudeAttemptsPerVersion: 'number'
};

export function loadLolConfig(file: string = LOL_FILE): LolConfig {
    const config = readJson(file);
    validate(config, LOL_SHAPE, file);
    return config as unknown as LolConfig;
}

/** 방향 규칙만 쓰는 곳(파서 테스트 등)용. `LolConfig`는 `LolRules`를 포함한다. */
export const loadLolRules = loadLolConfig;
