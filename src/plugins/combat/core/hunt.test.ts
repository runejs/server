import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { createCombatActor } from './_testing';
import { combatStateOf } from './combat-state';
import { huntTargets, startHunting } from './hunt';

const nearby: Player[] = [];
const mockSight = jest.fn((..._args: unknown[]) => true);

jest.mock('@engine/config/config-handler', () => ({
    findItem: jest.fn(),
    findNpc: jest.fn(() => ({ combat: { type: 'melee' } })),
    modMultiway: new Set(),
}));
jest.mock('@engine/world', () => ({ activeWorld: { findNearbyPlayers: () => nearby } }));
jest.mock('@engine/world/map/line-of-sight', () => ({ hasLineOfSight: (...args: unknown[]) => mockSight(...args) }));
jest.mock('@engine/util/rng', () => ({ random: () => 0, randomBetween: (min: number) => min }));

const WORLD = { instanceId: 'global' };

const scorpion = () => {
    const built = createCombatActor('npc', 'rs:scorpion');
    Object.assign(built.actor, {
        combatLevel: 14,
        instance: WORLD,
        exists: true,
        initialPosition: new Position(3200, 3200, 0),
    });
    return built;
};

const player = (x: number, y: number, combatLevel = 3) => {
    const built = createCombatActor('player');
    built.actor.position = new Position(x, y, 0);
    Object.assign(built.actor.skills, { getCombatLevel: () => combatLevel });
    Object.assign(built.actor, { instance: WORLD });
    return built;
};

describe('a scorpion hunting', () => {
    let npc: ReturnType<typeof scorpion>;

    beforeEach(() => {
        nearby.length = 0;
        npc = scorpion();
    });

    it('should find a weak player within its range', () => {
        nearby.push(player(3203, 3201).actor as unknown as Player);

        expect(huntTargets(npc.actor as unknown as Npc, 3)).toHaveLength(1);
    });

    it('should not find a player beyond its range, on another level, or too strong', () => {
        nearby.push(player(3204, 3200).actor as unknown as Player, player(3201, 3201, 29).actor as unknown as Player);
        const upstairs = player(3201, 3200).actor as unknown as Player;
        upstairs.position = new Position(3201, 3200, 1);
        nearby.push(upstairs);

        expect(huntTargets(npc.actor as unknown as Npc, 3)).toHaveLength(0);
    });

    it('should not find a player it cannot see, looked at from the player to its south-west tile', () => {
        const behindWall = player(3202, 3200).actor as unknown as Player;
        nearby.push(behindWall);
        mockSight.mockReturnValueOnce(false);

        expect(huntTargets(npc.actor as unknown as Npc, 3)).toHaveLength(0);
        expect(mockSight).toHaveBeenLastCalledWith(behindWall.position, npc.actor.position, 1, 1, WORLD);
        expect(huntTargets(npc.actor as unknown as Npc, 3)).toHaveLength(1);
    });

    it('should not find a player watching a cutscene', () => {
        const watching = player(3201, 3200).actor as unknown as Player;
        watching.lock.hold('cutscene');
        nearby.push(watching);

        expect(huntTargets(npc.actor as unknown as Npc, 3)).toHaveLength(0);
    });

    it('should not find a player someone else is fighting', () => {
        const victim = player(3201, 3200);
        combatStateOf(victim.actor).attackers.set(createCombatActor('npc').actor, victim.tickQueue.currentTick);
        nearby.push(victim.actor as unknown as Player);

        expect(huntTargets(npc.actor as unknown as Npc, 3)).toHaveLength(0);
    });

    describe('every tick', () => {
        it('should start a fight with the first player it finds, then stop looking', async () => {
            startHunting(npc.actor as unknown as Npc, 3);
            await npc.advance(1);
            expect(npc.actor.interact).not.toHaveBeenCalled();

            nearby.push(player(3201, 3200).actor as unknown as Player);
            await npc.advance(1);

            expect(npc.actor.haltRandomMovement).toHaveBeenCalled();
            expect(npc.actor.interact).toHaveBeenCalledTimes(1);
            await npc.advance(2);
            expect(npc.actor.interact).toHaveBeenCalledTimes(1);
        });

        it('should not stir for a player it sees further from its home than it goes', async () => {
            // It wanders no tile from home, so it goes two; the player is five off, and in its sight
            Object.assign(npc.actor, { movementRadius: 0 });
            nearby.push(player(3205, 3200).actor as unknown as Player);
            startHunting(npc.actor as unknown as Npc, 8);
            await npc.advance(3);

            expect(huntTargets(npc.actor as unknown as Npc, 8)).toHaveLength(1);
            expect(npc.actor.interact).not.toHaveBeenCalled();
            expect(npc.actor.haltRandomMovement).not.toHaveBeenCalled();
        });

        it('should look for nobody while a script walks it somewhere, and then do', async () => {
            const walk = { forced: true, moving: jest.fn(() => true) };
            Object.assign(npc.actor, { walkingQueue: walk });
            nearby.push(player(3201, 3200).actor as unknown as Player);
            startHunting(npc.actor as unknown as Npc, 3);
            await npc.advance(2);
            expect(npc.actor.interact).not.toHaveBeenCalled();

            walk.moving.mockReturnValue(false);
            await npc.advance(1);
            expect(npc.actor.interact).toHaveBeenCalledTimes(1);
        });

        it('should not look while it was in a fight in the last eight ticks', async () => {
            startHunting(npc.actor as unknown as Npc, 3);
            nearby.push(player(3201, 3200).actor as unknown as Player);
            combatStateOf(npc.actor).lastCombatTick = npc.tickQueue.currentTick;

            await npc.advance(7);
            expect(npc.actor.interact).not.toHaveBeenCalled();

            await npc.advance(2);
            expect(npc.actor.interact).toHaveBeenCalledTimes(1);
        });
    });

    it('should pass over a player wearing an item it is peaceful to', async () => {
        const { findItem, findNpc } = jest.requireMock('@engine/config/config-handler');
        findNpc.mockReturnValueOnce({ combat: { type: 'melee', peacefulToWearers: ['gwd:bandos_boots'] } });
        findItem.mockImplementation((key: string) => (key === 'gwd:bandos_boots' ? { gameId: 11836 } : null));
        const wearer = player(3203, 3201).actor as unknown as Player;
        Object.assign(wearer, { equipment: { items: [null, { itemId: 11836, amount: 1 }] } });
        const bare = player(3202, 3201).actor as unknown as Player;
        Object.assign(bare, { equipment: { items: [null, null] } });
        nearby.push(wearer, bare);
        expect(huntTargets(npc.actor as unknown as Npc, 3)).toEqual([bare]);
    });
});
