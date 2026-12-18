import type { DnfConfig } from '../../interfaces';
import { readJson, validate, type Shape } from '../env';

const DNF_FILE = 'config/dnf.json';
const DNF_SHAPE: Shape = {
    baseUrl: 'string',
    imageBaseUrl: 'string',
    webBaseUrl: 'string',
    timeoutMs: 'number',
    cacheTtlSec: 'number',
    cacheMaxEntries: 'number',
    serversTtlSec: 'number',
    searchLimitMax: 'number',
    rateLimitPerMin: 'number',
    characterZoom: 'number'
};

export function loadDnfConfig(file: string = DNF_FILE): DnfConfig {
    const config = readJson(file);
    validate(config, DNF_SHAPE, file);
    return config as unknown as DnfConfig;
}
