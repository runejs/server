import { readFileSync } from 'fs';
import { decodeLocs } from '../locs-codec';
import { nameHash } from '../build-cache';
import { Js5Store } from './store';

describe('XTEA', () => {
    it("decrypts every keyed 435 square's objects into an l-file that decodes to its end", () => {
        const store = Js5Store.open('cache');
        const keys: { name: string; key: number[] }[] = JSON.parse(readFileSync('data/config/xteas/435.json', 'utf8'));
        const groups = new Map([...store.referenceTable(5).groups].map(([id, group]) => [group.nameHash, id]));
        const failing: string[] = [];
        let decrypted = 0;
        for (const { name, key } of keys) {
            const group = groups.get(nameHash(name));
            if (group === undefined) {
                continue;
            }
            try {
                decodeLocs(store.groupFiles(5, group, key).get(0)!);
                decrypted++;
            } catch {
                failing.push(name);
            }
        }
        expect(failing).toEqual([]);
        expect(decrypted).toBe(482);
    });
});
