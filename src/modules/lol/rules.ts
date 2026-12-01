import type { LolRules } from '../../interfaces';
import { readJson, validate, type Shape } from '../env';

const LOL_FILE = 'config/lol.json';
const LOL_SHAPE: Shape = { lowerIsBetter: 'string[]' };

export function loadLolRules(file: string = LOL_FILE): LolRules {
    const rules = readJson(file);
    validate(rules, LOL_SHAPE, file);
    return rules as unknown as LolRules;
}
