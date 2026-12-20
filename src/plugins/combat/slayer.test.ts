const ITEMS: Record<string, number> = {
    'rs:leaf_bladed_spear': 4158,
    'rs:broad_arrows': 4160,
    'rs:slayer_staff': 4170,
    'rs:steel_sword': 1281,
};
jest.mock('@engine/config/config-handler', () => ({ findItem: (key: string) => (ITEMS[key] ? { gameId: ITEMS[key] } : null) }));
jest.mock('../../../data/config/slayer.json', () => ({ levels: { 'rs:turoth': 55, 'rs:kurask:1609': 70, 'rs:gargoyle': 75 } }), {
    virtual: false,
});
let hitpoints = 50;
const setTo: number[] = [];
jest.mock('./core/combat-state', () => ({
    hitpointsOf: () => hitpoints,
    setHitpoints: (_npc: unknown, value: number) => setTo.push(value),
}));
const died: unknown[] = [];
jest.mock('./core/death', () => ({ die: (npc: unknown) => died.push(npc) }));
jest.mock('./core/attack-rules', () => ({ setAttackRule: () => undefined }));
jest.mock('./core/effects', () => ({ baseLevelOf: () => 1, drainCurrentStat: () => undefined, setStat: () => undefined }));
jest.mock('./core/hits', () => ({ dealDamage: () => undefined, queueHit: () => undefined }));
jest.mock('./core/npc-attacks', () => ({ npcAttacksOf: () => [], setNpcAttackRule: () => undefined }));
jest.mock('./core/projectiles', () => ({ fireProjectile: () => 0, flightDistance: () => 1 }));
jest.mock('./prayer/prayers', () => ({ protectsFrom: () => false }));

import type { CombatModifierAction } from '@engine/action/pipe/combat-modifier.action';
import type { Actor } from '@engine/world/actor/actor';
import { finishWithItem, leafBladed, standsAtAHitpoint } from './slayer.plugin';

const player = (main?: number, quiver?: number) =>
    ({
        type: 'player',
        getEquippedItem: (slot: string) =>
            slot === 'main_hand' && main ? { itemId: main } : slot === 'quiver' && quiver ? { itemId: quiver } : null,
    }) as unknown as Actor;
const npc = (key: string) => ({ type: 'npc', key, playAnimation: jest.fn(), changeType: jest.fn() }) as unknown as Actor;
const roll = (attacker: Actor, defender: Actor, combatType: CombatModifierAction['combatType'], spell?: string): number[] => {
    const action = {
        stage: 'damage',
        combatType,
        attackType: 'stab',
        attacker,
        defender,
        multipliers: [],
        bonuses: [],
        spell,
    } as CombatModifierAction;
    leafBladed(action);
    return action.multipliers;
};

describe('turoth and kurask', () => {
    it('take harm from the leaf-bladed spear, broad arrows and Magic Dart, and from nothing else', () => {
        expect(roll(player(4158), npc('rs:turoth'), 'melee')).toEqual([]);
        expect(roll(player(undefined, 4160), npc('rs:kurask:1609'), 'ranged')).toEqual([]);
        expect(roll(player(4170), npc('rs:turoth'), 'magic', 'rs:magic_dart')).toEqual([]);
        // Another spell, though cast with the Slayer staff
        expect(roll(player(4170), npc('rs:turoth'), 'magic', 'rs:fire_bolt')).toEqual([0]);
        expect(roll(player(1281), npc('rs:turoth'), 'melee')).toEqual([0]);
        expect(roll(player(4158), npc('rs:turoth'), 'ranged')).toEqual([0]);
    });

    it('leave every other NPC to its usual rolls', () => {
        expect(roll(player(1281), npc('rs:goblin'), 'melee')).toEqual([]);
    });
});

describe('a gargoyle', () => {
    beforeEach(() => {
        setTo.length = 0;
        died.length = 0;
    });

    it('is spared at a hitpoint by a blow that would kill it', () => {
        const spare = jest.fn();
        standsAtAHitpoint({ npc: npc('rs:gargoyle') as never, killer: null, spare });
        expect(spare).toHaveBeenCalled();
        expect(setTo).toEqual([1]);
    });

    it('cracks apart under the rock hammer at 8 hitpoints or fewer (recorded), broken, and then may die', () => {
        const sendMessage = jest.fn();
        const player = { sendMessage, playAnimation: jest.fn(), playSound: jest.fn() };
        const gargoyle = npc('rs:gargoyle');
        hitpoints = 9;
        finishWithItem({ player, npc: gargoyle } as never);
        expect(sendMessage).toHaveBeenLastCalledWith("The gargoyle isn't weak enough to be harmed by the hammer.");
        expect(died).toEqual([]);
        // The pound and its sound, early or not
        expect(player.playAnimation).toHaveBeenLastCalledWith(401);
        expect(player.playSound).toHaveBeenLastCalledWith(2567);
        hitpoints = 8;
        finishWithItem({ player, npc: gargoyle } as never);
        expect(sendMessage).toHaveBeenLastCalledWith('The gargoyle cracks apart.');
        expect((gargoyle as unknown as { changeType: jest.Mock }).changeType).toHaveBeenCalledWith('rs:gargoyle:1611');
        expect(died).toEqual([gargoyle]);
        // Hammered, its death is no longer spared
        const spare = jest.fn();
        standsAtAHitpoint({ npc: gargoyle as never, killer: null, spare });
        expect(spare).not.toHaveBeenCalled();
    });
});
