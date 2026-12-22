import * as registry from '../../../../data/config/npc-registry.json';
import { CITIZENS } from './citizens';
import { BARBARIANS } from './common-kinds';

/** Every key a list names is an NPC's: a key that is nobody's would leave its NPC silent, and say nothing of it. */
describe('the common people', () => {
    const known = new Set(Object.values(registry).flatMap(part => (typeof part === 'object' ? Object.keys(part) : [])));

    it.each([
        ['men and women', CITIZENS],
        ['barbarians', BARBARIANS],
    ])('names %s who exist, each once', (_, keys) => {
        expect(keys.filter(key => !known.has(key))).toEqual([]);
        expect(new Set(keys).size).toBe(keys.length);
    });
});
