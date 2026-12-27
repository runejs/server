import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from '../core/_testing';
import { combatStateOf, rememberAttack } from '../core/combat-state';
import { type PendingHit, queueHit } from '../core/hits';
import { resolveMelee } from '../core/rolls';
import { specialAttackHandler } from '../core/specials';
import './bone-weapons.plugin';
import './darklight.plugin';
import './dragon-mace.plugin';
import './rune-claws.plugin';

const LEVEL = 40;
const MAX_HIT = 20;
let demon = false;

jest.mock('../core/npc-details', () => ({
    npcDetailsOf: () => ({ skills: { attack: 40, strength: 40, defence: 40 }, combat: { demon } }),
    goesUnnoticed: () => false,
}));
jest.mock('../core/hits', () => ({ queueHit: jest.fn(), showBlock: jest.fn() }));
jest.mock('../core/strategies/ranged', () => ({ shoot: jest.fn() }));
jest.mock('../core/rolls', () => ({
    playerMeleeRoll: () => ({ attackRoll: 100, maxHit: 20, attackType: 'slash' }),
    resolveMelee: jest.fn(),
}));

describe('the specials of the rune claws, the dragon mace, Darklight and the bone dagger', () => {
    let player: Player;
    let monster: Actor;
    const levels = () => (['attack', 'strength', 'defence'] as const).map(skill => monster.skills.get(skill).level);

    /** Performs the special with the blow it is given, and lands it. */
    const perform = async (key: string, blow: Partial<PendingHit>): Promise<void> => {
        jest.mocked(resolveMelee).mockResolvedValueOnce({ accurate: true, damage: 0, ...blow } as PendingHit);
        await specialAttackHandler(key)!(player, monster);
        const hit = jest.mocked(queueHit).mock.lastCall![1];
        hit.landed?.(hit.damage);
    };
    const options = () => jest.mocked(resolveMelee).mock.lastCall![3];

    beforeEach(() => {
        demon = false;
        player = Object.assign(createCombatActor('player').actor, { username: 'me' }) as unknown as Player;
        monster = Object.assign(createCombatActor('npc').actor, { uuid: 'monster' });
        for (const actor of [player as unknown as Actor, monster]) {
            Object.assign(actor, { playGraphics: jest.fn() });
        }
        (['attack', 'strength', 'defence'] as const).forEach(skill => monster.skills.setLevel(skill, LEVEL));
    });

    it('Impale strikes a tenth harder, and keeps the next blow back a tick', async () => {
        combatStateOf(player).nextAttackTick = 7;
        await perform('rs:rune_claws', {});
        expect(jest.mocked(resolveMelee).mock.lastCall![2].maxHit).toBe(MAX_HIT * 1.1);
        expect(combatStateOf(player).nextAttackTick).toBe(8);
    });

    it('Shatter strikes half again as hard, no surer than a plain blow', async () => {
        await perform('rs:dragon_mace', {});
        expect(jest.mocked(resolveMelee).mock.lastCall![2]).toEqual({ attackRoll: 100, maxHit: MAX_HIT * 1.5, attackType: 'slash' });
    });

    it('Weaken takes one and a twentieth off three levels, and as much again', async () => {
        await perform('rs:darklight', {});
        expect(levels()).toEqual([37, 37, 37]);
        await perform('rs:darklight', {});
        expect(levels()).toEqual([34, 34, 34]);
        expect(jest.mocked(resolveMelee).mock.lastCall![2].attackType).toBe('stab');
    });

    it('Weaken takes one and a tenth off a demon, and nothing when it misses', async () => {
        demon = true;
        await perform('rs:darklight', { accurate: false });
        expect(levels()).toEqual([40, 40, 40]);
        await perform('rs:darklight', {});
        expect(levels()).toEqual([35, 35, 35]);
    });

    it('Backstab lowers Defence by the damage, and not again until it is back', async () => {
        await perform('rs:bone_dagger', { damage: 6 });
        expect(levels()).toEqual([40, 40, 34]);
        await perform('rs:bone_dagger', { damage: 6 });
        expect(levels()).toEqual([40, 40, 34]);
    });

    it('Backstab cannot miss one nobody has hit, or whom somebody else hit last', async () => {
        const other = Object.assign(createCombatActor('player').actor, { username: 'other' });
        await perform('rs:bone_dagger', {});
        expect(options()).toEqual({ guaranteed: true });
        rememberAttack(monster, player as unknown as Actor, 3);
        await perform('rs:bone_dagger', {});
        expect(options()).toEqual({ guaranteed: false });
        rememberAttack(monster, other, 0);
        await perform('rs:bone_dagger', {});
        expect(options()).toEqual({ guaranteed: true });
    });
});
