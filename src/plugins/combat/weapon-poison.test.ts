import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import type { ItemDetails } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { Filestore } from '@runejs/filestore';
import * as poisonedWeapons from '../../../data/config/poisoned-weapons.json';
import { RANGED_POISON_PENALTY, poisonDamage, venomOf } from './core/poison';
import { WEAPONS } from './weapon-poison.plugin';

const ITEMS = join(__dirname, '../../../data/config/items');
type Entry = { metadata?: Record<string, unknown>; variations?: (Entry & { suffix: string })[] };
const metadata: Record<string, Entry['metadata']> = {};
for (const name of readdirSync(ITEMS, { recursive: true, encoding: 'utf8' }).filter(each => each.endsWith('.json'))) {
    for (const [key, entry] of Object.entries<Entry>(JSON.parse(readFileSync(join(ITEMS, name), 'utf8')))) {
        metadata[key] ??= entry.metadata;
        entry.variations?.forEach(variation => (metadata[`${key}:${variation.suffix}`] = variation.metadata));
    }
}

const BY_HAND = /_(dagger|spear)$/;
const firstBeat = (key: string, penalty: number): number =>
    poisonDamage(venomOf({ metadata: metadata[key] } as unknown as ItemDetails, 1, penalty) ?? 0);

/**
 * "Players poisoned by a dagger or spear poisoned with Weapon poison are dealt 4 points of poison damage initially ... For projectiles, the initial damage is 2"; 5 and
 * 3 with the (+), 6 and 4 with the (++): the RuneScape wiki's pages of the three, 23 June 2007.
 */
describe('a poisoned weapon', () => {
    it.each(Object.entries(poisonedWeapons.forms))('%s: begins with more the stronger its poison', (clean, forms) => {
        const byHand = BY_HAND.test(clean);
        const beats = forms.slice(0, 3).map(form => firstBeat(form, byHand ? 0 : RANGED_POISON_PENALTY));
        expect(beats).toEqual(byHand ? [4, 5, 6] : [2, 3, 4]);
    });
});

/** Poisoned things of the 435 that nothing clean stands behind. */
const NOTHING_CLEAN: Record<string, [number, string][]> = {
    '(p)': [
        [818, 'Poisoned dart(p)'],
        [1235, 'Poisoned dagger(p)'],
    ],
    '(p+)': [[5684, 'Poison dagger(p+)']],
    '(p++)': [[5702, 'Poison dagger(p++)']],
};
const LAST_ITEM = 9925;

describe('weapon poison', () => {
    it.each(Object.keys(NOTHING_CLEAN).map((mark, strength) => [mark, strength] as const))(
        'has a way to every weapon the cache has with a %s behind its name',
        (mark, strength) => {
            const { itemStore } = new Filestore('cache', { xteas: {} }).configStore;
            const named = Array.from({ length: LAST_ITEM + 1 }, (_, id) => id).flatMap(id => {
                const { name, widgetOptions } = itemStore.getItem(id) ?? {};
                return name?.endsWith(mark) && widgetOptions?.includes('Wield') ? [[id, name] as const] : [];
            });
            // The count, so that a cache that does not read fails here and not in silence
            expect(named.length).toBeGreaterThan(50);
            const reached = new Set([...WEAPONS.values()].map(({ forms }) => gameId(forms[strength])));
            expect(named.filter(([id]) => !reached.has(id))).toEqual(NOTHING_CLEAN[mark]);
            expect([...reached].filter(id => !named.some(([each]) => each === id))).toEqual([]);
        },
    );
});
