import type { CombatModifierAction, CombatModifierActionHook } from '@engine/action/pipe/combat-modifier.action';
import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './core/_testing';
import { spellByKey } from './core/spells';
import prayerPlugin from './prayer/prayer.plugin';
import { activatePrayer, prayers } from './prayer/prayers';

/** Numbers Jagex printed in its own manual of autumn 2006 (research/JAGEX-MANUAL-2006.md), where ours had another's. */

describe('the strike spells (article 1917, 2 November 2006)', () => {
    it.each([
        ['strike', [2, 4, 6, 8]],
        ['bolt', [9, 10, 11, 12]],
        ['blast', [13, 14, 15, 16]],
        ['wave', [17, 18, 19, 20]],
    ])('hit as hard as they say: %s', (kind, most) => {
        expect(['wind', 'water', 'earth', 'fire'].map(element => spellByKey(`rs:${element}_${kind}`)?.maxHit)).toEqual(most);
    });
});

describe('a protection prayer against another player (article 1696, 5 December 2006)', () => {
    const praying = (style: 'melee' | 'ranged' | 'magic'): Player => {
        const player = Object.assign(createCombatActor('player').actor, { headIcon: -1 }) as unknown as Player;
        player.skills.setExp('prayer', player.skills.getExpForLevel(43));
        player.skills.setLevel('prayer', 43);
        activatePrayer(player, prayers.find(({ protects }) => protects === style)!);
        return player;
    };
    const { handler } = prayerPlugin.hooks!.find(
        hook => hook.type === 'combat_modifier' && (hook as CombatModifierActionHook).stages === 'maxHit',
    ) as CombatModifierActionHook;

    it.each(['melee', 'ranged', 'magic'] as const)('halves what %s can do', async combatType => {
        const multipliers: number[] = [];
        const attacker = createCombatActor('player').actor as unknown as Player;
        await handler!({ attacker, defender: praying(combatType), combatType, multipliers } as unknown as CombatModifierAction);
        expect(multipliers.filter(multiplier => multiplier !== 1)).toEqual([0.5]);
    });
});
