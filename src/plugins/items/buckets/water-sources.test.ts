import { objectId } from '@engine/config/config-handler';
import { Filestore } from '@runejs/filestore';
import * as data from '../../../../data/config/water-sources.json';

/** What water comes out of, by the name's last word, and the barrels and pumps named for water. */
const GIVES_WATER =
    /^(?!Bar pumps|Barrel Tap|Output Tap|Steam)(.*\b(sink|fountain|well|tap|water ?pump|water barrel)|Pump( and (drain|tub))?|Fountain of Heroes|Sink space)$/i;

describe("the cache's water", () => {
    const listed = [data.sources, data.wells, data.notWater].flatMap(list => Object.keys(list));
    const numbers = listed.map(key => Number(key.replace('rs:object/', '')));
    const { objectStore } = new Filestore('cache', { xteas: {} }).configStore;

    it('names each object once, by a key an object has', () => {
        expect(new Set(listed).size).toBe(listed.length);
        for (const key of [...listed, ...Object.keys(data.sandpits)]) {
            expect([key, objectId(key)]).toEqual([key, Number(key.replace('rs:object/', ''))]);
        }
    });

    it('has a place for every sink, fountain, well, pump, tap and water barrel in it', () => {
        const missing: string[] = [];
        for (let id = 0; id < 19200; id++) {
            let name: string | null | undefined;
            try {
                name = objectStore.getObject(id)?.name;
            } catch {
                continue;
            }
            if (name && GIVES_WATER.test(name) && !numbers.includes(id)) {
                missing.push(`${id} ${name}`);
            }
        }
        expect(missing).toEqual([]);
    });
});
