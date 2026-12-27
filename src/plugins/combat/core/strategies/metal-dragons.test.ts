import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { createCombatActor } from '../_testing';
import { combatStateOf } from '../combat-state';
import { breathe, breatheFromAfar } from '../dragonfire';
import { npcStrategy } from './npc';

const dice = { next: 0 };
jest.mock('@engine/util/rng', () => ({ random: () => dice.next, randomBetween: (from: number) => from }));
jest.mock('@engine/config/config-handler', () => ({ findItem: jest.fn(), findNpc: jest.fn() }));
jest.mock('../npc-details', () => ({
    npcDetailsOf: () => ({
        combat: {
            type: 'melee',
            attackType: 'stab',
            dragonfire: { chance: 0.25, range: 8 },
            attacks: [{ type: 'melee', attackRange: 1, weight: 1 }],
        },
        combatAnimations: { attack: 80 },
    }),
    npcSoundsOf: () => ({}),
    goesUnnoticed: () => false,
    missesUnnoticed: () => false,
}));
// By distance alone: what bars the way between is the scene's to ask
jest.mock('../reach', () => {
    const gap = (a: { position: Position }, b: { position: Position }) => a.position.x - b.position.x;
    return {
        ...jest.requireActual('../reach'),
        withinMeleeReach: (a: { position: Position }, b: { position: Position }, range = 1) => gap(a, b) >= 1 && gap(a, b) <= range,
        distanceToFootprint: gap,
    };
});
jest.mock('../dragonfire', () => ({ ...jest.requireActual('../dragonfire'), breathe: jest.fn(), breatheFromAfar: jest.fn() }));

/** Sent to bite somebody it could not get at, a metal dragon stood idle for good: it chose anew only when it struck. */
describe('a metal dragon', () => {
    const build = (distance: number) => {
        const dragon = createCombatActor('npc', 'rs:iron_dragon').actor as unknown as Npc;
        const player = createCombatActor('player').actor;
        Object.assign(dragon, { position: new Position(3200 + distance, 3200, 0), size: 4, actionPipeline: { call: jest.fn() } });
        player.position = new Position(3200, 3200, 0);
        return { dragon, player, strategy: npcStrategy(dragon) };
    };

    beforeEach(() => jest.clearAllMocks());

    it.each([2, 3, 4, 5, 6, 7, 8])(
        'has a player %i tiles off in reach, though it had made up its mind to bite, and breathes at them',
        async distance => {
            const { dragon, player, strategy } = build(distance);
            combatStateOf(dragon).breathMode = 'melee';
            expect(strategy.reach(dragon, player)).toBe(true);
            // Whatever the dice say: a nought is always a yes
            dice.next = 0;
            await strategy.perform(dragon, player);
            expect(breatheFromAfar).toHaveBeenCalledTimes(1);
            expect(breathe).not.toHaveBeenCalled();
            expect(combatStateOf(dragon).breathMode).toBe('range');
            expect(strategy.reach(dragon, player)).toBe(true);
        },
    );

    it('closes in on a player beside it only', async () => {
        const { dragon, player, strategy } = build(1);
        dice.next = 0;
        await strategy.perform(dragon, player);
        expect(breatheFromAfar).toHaveBeenCalledTimes(1);
        expect(combatStateOf(dragon).breathMode).toBe('melee');
    });
});
