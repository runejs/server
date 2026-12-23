import { gameId } from '@engine/config/item-keys';
import { Filestore } from '@runejs/filestore';
import * as poisonedWeapons from '../../../data/config/poisoned-weapons.json';

/** Each poisoned form against the cache's own names, whose long ones are shortened ("Addy knife(p++)", "Bronze jav'n(p++)"). */
const LETTERS = ['(p)', '(p+)', '(p++)', '(kp)'];
const plain = (name: string): string =>
    name
        .replace(/ ?\(k?p\+*\)$/, '')
        .toLowerCase()
        .replace(/^(adamantite|adam|addy)\b/, 'adamant')
        .replace(/^runite\b/, 'rune')
        .replace(/^drag\b/, 'dragon')
        .replace("br'ze", 'bronze')
        .replace("jav'n", 'javelin');

describe('the weapons a cleaning cloth cleans', () => {
    const { itemStore } = new Filestore('cache', { xteas: {} }).configStore;
    const nameOf = (key: string): string => itemStore.getItem(gameId(key))!.name!;
    const rows = Object.entries(poisonedWeapons.forms);

    it('are the poisoned forms of the same weapon, weakest first', () => {
        for (const [clean, poisoned] of rows) {
            expect(poisoned.map(form => plain(nameOf(form)))).toEqual(poisoned.map(() => plain(nameOf(clean))));
            expect(poisoned.map(form => nameOf(form).match(/\(k?p\+*\)$/)?.[0])).toEqual(LETTERS.slice(0, poisoned.length));
        }
    });

    it('are all there are but four, which have no clean form, and a mould', () => {
        const ours = new Set(rows.flatMap(([, poisoned]) => poisoned.map(gameId)));
        const others: string[] = [];
        for (const [id, item] of itemStore.decodeItemStore().entries()) {
            if (item?.name && /\((k?p\+*)\)$/.test(item.name) && !ours.has(id)) {
                others.push(item.name);
            }
        }
        expect(others).toEqual(['Poisoned dart(p)', 'Poisoned dagger(p)', 'Poison dagger(p+)', 'Poison dagger(p++)', 'Camel mould (p)']);
    });
});
