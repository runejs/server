import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { createActorHarness } from '@engine/world/actor/utils/_testing';
import { bleat, shearAction } from './sheep-plugin.plugin';

jest.mock('@engine/util/rng', () => ({ random: () => mockRoll, randomBetween: () => 10 }));
let mockRoll = 0.9;

/**
 * A sheep over a real NPC tick queue, so its own waits are driven the same way as the player's.
 */
const createSheep = () => {
    const actor = createActorHarness('npc');
    let exists = true;
    // A getter, not a value: Object.assign would freeze `exists` at its first read.
    Object.defineProperty(actor.actor, 'exists', { get: () => exists });
    const npc = Object.assign(actor.actor, {
        say: jest.fn(),
        playSound: jest.fn(),
        face: jest.fn(),
        forceMovement: jest.fn(),
        transformInto: jest.fn(),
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
        });

        it('gives wool a tick later', () => {
            expect(player.carried()).toEqual([gameId('rs:wool')]);
        });

        it('leaves the sheep naked', () => {
            expect(sheep.npc.transformInto).toHaveBeenCalledWith('rs:naked_sheep');
        });

        describe('and the wool grows back', () => {
            // The sheep's harness had no turn in the shearing tick, so its wait counts from its next
            beforeEach(async () => {
                await sheep.advance(11);
            });

            it('as a sheep again', () => {
                expect(sheep.npc.transformInto).toHaveBeenLastCalledWith('rs:sheep');
            });
        });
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

    it('bleats when its rhythm and the roll say so', () => {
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
