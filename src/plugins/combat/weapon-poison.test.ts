import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import type { ItemDetails } from '@engine/config/item-config';
import * as poisonedWeapons from '../../../data/config/poisoned-weapons.json';
import { RANGED_POISON_PENALTY, poisonDamage, venomOf } from './core/poison';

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
