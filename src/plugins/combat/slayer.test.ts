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
jest.mock('./core/npc-attacks', () => ({ npcAttacksOf: () => [], swingAnimationOf: () => undefined, setNpcAttackRule: () => undefined }));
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
const npc = (key: string) => {
    const waiting: { ticks: number; done: () => void }[] = [];
    return {
        type: 'npc',
        key,
        playAnimation: jest.fn(),
        changeType: jest.fn(),
        tickQueue: { requestTicks: ({ ticks }: { ticks: number }) => new Promise<void>(done => waiting.push({ ticks, done })) },
        /** Lets the waits of so many ticks run out. */
        async after(ticks: number) {
            waiting.filter(wait => wait.ticks === ticks).forEach(wait => wait.done());
            await new Promise(setImmediate);
        },
    } as unknown as Actor & { changeType: jest.Mock; after(ticks: number): Promise<void> };
};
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

    it('cracks apart under the rock hammer at 8 hitpoints or fewer, a tick and two ticks on as recorded, and then may die', async () => {
        const sendMessage = jest.fn();
        const player = { sendMessage, playAnimation: jest.fn(), playSound: jest.fn() };
        const gargoyle = npc('rs:gargoyle');
        hitpoints = 9;
        finishWithItem({ player, npc: gargoyle } as never);
        expect(sendMessage).toHaveBeenLastCalledWith("The gargoyle isn't weak enough to be harmed by the hammer.");
        expect(died).toEqual([]);
        // The pound, early or not, and no sound to it
        expect(player.playAnimation).toHaveBeenLastCalledWith(401);
        hitpoints = 8;
        finishWithItem({ player, npc: gargoyle } as never);
        expect(sendMessage).toHaveBeenCalledTimes(1);
        await gargoyle.after(1);
        expect(sendMessage).toHaveBeenLastCalledWith('The gargoyle cracks apart.');
        // A blow that lands before it breaks does not take the crack from it
        const spare = jest.fn();
        standsAtAHitpoint({ npc: gargoyle as never, killer: null, spare });
        expect(spare).toHaveBeenCalledTimes(1);
        expect(died).toEqual([]);
        await gargoyle.after(2);
        expect(gargoyle.changeType).toHaveBeenCalledWith('rs:gargoyle:1611');
        expect(died).toEqual([gargoyle]);
        expect(player.playSound).not.toHaveBeenCalled();
        // Broken, its death is no longer spared
        standsAtAHitpoint({ npc: gargoyle as never, killer: null, spare });
        expect(spare).toHaveBeenCalledTimes(1);
    });
});
