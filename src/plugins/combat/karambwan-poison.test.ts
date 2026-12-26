import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import type { CombatModifierAction, CombatType, combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import type { ItemDetails } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import * as poisonedWeapons from '../../../data/config/poisoned-weapons.json';
import { poisonDamage, venomOf } from './core/poison';
import plugin from './shaikahan.plugin';

const ITEMS = join(__dirname, '../../../data/config/items');
type Entry = { metadata?: Record<string, unknown>; variations?: (Entry & { suffix: string })[] };
const metadata: Record<string, Entry['metadata']> = {};
for (const name of readdirSync(ITEMS, { recursive: true, encoding: 'utf8' }).filter(each => each.endsWith('.json'))) {
    for (const [key, entry] of Object.entries<Entry>(JSON.parse(readFileSync(join(ITEMS, name), 'utf8')))) {
        metadata[key] ??= entry.metadata;
        entry.variations?.forEach(variation => (metadata[`${key}:${variation.suffix}`] = variation.metadata));
    }
}

/** All that its poison does, from the first beat to the last, where it takes. */
const doneBy = (key: string): number => {
    let sum = 0;
    for (let severity = venomOf({ metadata: metadata[key] } as unknown as ItemDetails, 1) ?? 0; severity > 0; severity--) {
        sum += poisonDamage(severity);
    }
    return sum;
};

const spears = Object.entries(poisonedWeapons.forms).filter(([clean]) => clean.endsWith('_spear'));

describe('Karambwan paste on a spear', () => {
    it.each(spears)('%s: does more than weapon poison, and less than either stronger kind', (_, forms) => {
        const [plain, extra, superb, karambwan] = forms.map(doneBy);
        expect(plain).toBeGreaterThan(0);
        expect([plain, karambwan, extra, superb]).toEqual([plain, karambwan, extra, superb].sort((a, b) => a - b));
        expect(new Set([plain, karambwan, extra, superb]).size).toBe(4);
    });
});

describe('the Shaikahan', () => {
    const { handler, stages } = plugin.hooks[0] as unknown as { handler: combatModifierActionHandler; stages: string[] };
    const struck = (weapon: string | null, combatType: CombatType = 'melee', key = 'rs:the_shaikahan'): number[] => {
        const attacker = { type: 'player', getEquippedItem: () => (weapon ? { itemId: gameId(weapon) } : null) };
        const action = { combatType, attacker, defender: { type: 'npc', key }, multipliers: [] } as unknown as CombatModifierAction;
        void handler(action);
        return action.multipliers;
    };

    it('is struck by a spear with the paste on, of any metal', () => {
        expect(spears.map(([, forms]) => struck(forms[3]))).toEqual(spears.map(() => []));
    });

    it('is not by a clean spear, one with another poison, a bare hand, a bow or a spell', () => {
        expect([struck('rs:rune_spear'), struck('rs:rune_spear_p_plus_plus'), struck(null)]).toEqual([[0], [0], [0]]);
        expect([struck('rs:rune_spear_kp', 'ranged'), struck('rs:rune_spear_kp', 'magic')]).toEqual([[0], [0]]);
        // Neither where the roll is made nor where one is passed over
        expect(stages).toEqual(['accuracy', 'damage']);
    });

    it('is the only one so', () => {
        expect(struck('rs:rune_spear', 'melee', 'rs:goblin')).toEqual([]);
    });
});
