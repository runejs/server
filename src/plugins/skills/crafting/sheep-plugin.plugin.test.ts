import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import { findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { createActorHarness } from '@engine/world/actor/utils/_testing';
import { bleat, shearAction } from './sheep-plugin.plugin';

const mockSheepIds: Record<string, number> = {
    'rs:sheep': 43,
    'rs:naked_sheep': 42,
    'rs:sheep:1762': 1762,
    'rs:sheep:1763': 1763,
    'rs:sheep:1764': 1764,
    'rs:sheep:1765': 1765,
};
jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findNpc: (key: string) => ({ gameId: mockSheepIds[key] }),
}));
jest.mock('@engine/util/rng', () => ({ random: () => mockRoll, randomBetween: () => 10 }));
let mockRoll = 0.9;

/**
 * A sheep over a real NPC tick queue, so its own waits are driven the same way as the player's.
 */
const createSheep = (key = 'rs:sheep') => {
    const actor = createActorHarness('npc');
    let exists = true;
    // A getter, not a value: Object.assign would freeze `exists` at its first read.
    Object.defineProperty(actor.actor, 'exists', { get: () => exists });
    const npc = Object.assign(actor.actor, {
        key,
        id: findNpc(key).gameId,
        say: jest.fn(),
        playSound: jest.fn(),
        face: jest.fn(),
        forceMovement: jest.fn(),
        transformInto: jest.fn((into: string) => Object.assign(actor.actor, { id: findNpc(into).gameId })),
    }) as unknown as Npc;
    return { ...actor, npc, despawn: () => (exists = false) };
};

describe('shearing a sheep', () => {
    let player: ReturnType<typeof createPlayerHarness>;
    let sheep: ReturnType<typeof createSheep>;

    const shear = () =>
        shearAction({
            player: player.player,
            npc: sheep.npc,
            item: { itemId: gameId('rs:shears'), amount: 1 },
        } as unknown as ItemOnNpcAction);

    beforeEach(() => {
        player = createPlayerHarness();
        sheep = createSheep();
    });

    describe('when the sheep stays put', () => {
        beforeEach(async () => {
            mockRoll = 0.9;
            shear();
            await player.advance(1);
            expect(player.carried()).toEqual([]);
            await player.advance(1);
        });

        it('gives wool two ticks later', () => {
            expect(player.carried()).toEqual([gameId('rs:wool')]);
        });

        it('leaves the sheep naked', () => {
            expect(sheep.npc.transformInto).toHaveBeenCalledWith('rs:naked_sheep');
        });

        it('has none for a second pair of shears', async () => {
            shear();
            await player.advance(2);
            expect(player.carried()).toEqual([gameId('rs:wool')]);
            expect(player.player.sendMessage).toHaveBeenLastCalledWith('This sheep has already been shorn.');
        });

        it('bleats a tick after', async () => {
            await sheep.advance(2);
            expect(sheep.npc.say).toHaveBeenCalledWith('Baa!');
        });

        it('is still bald for a while', async () => {
            await sheep.advance(90);
            expect(sheep.npc.transformInto).toHaveBeenCalledTimes(1);
        });

        describe('and the wool grows back', () => {
            // The sheep's harness had no turn in the shearing tick, so its wait counts from its next
            beforeEach(async () => {
                await sheep.advance(101);
            });

            it('as a sheep again', () => {
                expect(sheep.npc.transformInto).toHaveBeenLastCalledWith('rs:sheep');
            });
        });
    });

    it.each([
        ['rs:sheep:1763', 'rs:sheep:1762'],
        ['rs:sheep:1765', 'rs:sheep:1764'],
    ])('shears the other sheep too: %s', async (key, shorn) => {
        mockRoll = 0.9;
        sheep = createSheep(key);
        shear();
        await player.advance(2);
        expect(player.carried()).toEqual([gameId('rs:wool')]);
        expect(sheep.npc.transformInto).toHaveBeenCalledWith(shorn);
    });

    describe('when the sheep gets away', () => {
        beforeEach(async () => {
            mockRoll = 0.1;
            shear();
            await player.advance(1);
        });

        it('gives nothing', () => {
            expect(player.carried()).toEqual([]);
        });

        it('runs off', () => {
            expect(sheep.npc.forceMovement).toHaveBeenCalled();
        });
    });
});

describe('a sheep bleating on its own', () => {
    let sheep: ReturnType<typeof createSheep>;

    beforeEach(async () => {
        mockRoll = 0.1;
        sheep = createSheep();
        // Started at its spawn, between ticks: its first wait counts from the coming tick
        bleat(sheep.npc);
        await sheep.advance(11);
    });

    it('bleats when its rhythm says so', () => {
        expect(sheep.npc.say).toHaveBeenCalledWith('Baa!');
    });

    describe('once it is gone', () => {
        beforeEach(async () => {
            sheep.despawn();
            (sheep.npc.say as jest.Mock).mockClear();
            await sheep.advance(20);
        });

        it('falls silent', () => {
            expect(sheep.npc.say).not.toHaveBeenCalled();
        });
    });
});
