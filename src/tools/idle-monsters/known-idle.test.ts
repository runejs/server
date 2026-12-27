import { readFileSync } from 'fs';
import { join } from 'path';
import { dataPath } from '@engine/config/data-dir';

const known: Record<string, string[]> = JSON.parse(readFileSync(join(__dirname, 'known-idle.json'), 'utf8'));
const { ids }: { ids: Record<string, number> } = JSON.parse(readFileSync(dataPath('config', 'npc-registry.json'), 'utf8'));

describe('the monsters that rightly stand idle', () => {
    it('are monsters of ours, each once', () => {
        const keys = Object.values(known).flat();
        expect(keys.filter(key => !(key in ids))).toEqual([]);
        expect(new Set(keys).size).toBe(keys.length);
    });

    it('have a reason that says who says so', () => {
        expect(Object.keys(known).filter(reason => !/Lost City|wiki|recording|film|manual|tip\.it/.test(reason))).toEqual([]);
    });
});
