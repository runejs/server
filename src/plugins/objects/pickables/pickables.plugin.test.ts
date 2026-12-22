import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { action } from './pickables.plugin';

jest.mock('@engine/util/rng', () => ({ random: () => mockRoll }));
let mockRoll = 0.5;

describe('picking a crop', () => {
    const wheat = { objectId: 313, x: 3200, y: 3290, level: 0 };

    let harness: ReturnType<typeof createPlayerHarness>;

    const pick = (name: string, object = wheat) =>
        action({
            player: harness.player,
            object,
            objectConfig: { name },
            position: harness.player.position,
            option: 'pick',
            cacheOriginal: true,
        } as unknown as ObjectInteractionAction);

    beforeEach(() => {
        harness = createPlayerHarness();
        mockRoll = 0.5;
    });

    describe('wheat, on the tick it is clicked', () => {
        beforeEach(() => {
            pick('Wheat');
        });

        it('plays the picking animation', () => {
            expect(harness.player.playAnimation).toHaveBeenCalledWith(827);
        });

        it('delays the player, so input is ignored for the tick', () => {
            expect(harness.delayManager.isDelayed()).toBe(true);
        });

        it('has not given anything yet', () => {
            expect(harness.carried()).toEqual([]);
        });
    });

    describe('wheat, one tick later', () => {
        beforeEach(async () => {
            pick('Wheat');
            await harness.advance(1);
        });

        it('gives grain', () => {
            expect(harness.carried()).toEqual([gameId('rs:grain')]);
        });

        it('says what was picked', () => {
            expect(harness.player.sendMessage).toHaveBeenCalledWith('You pick some grain.');
        });

        it('takes the crop away for thirty ticks', () => {
            expect(harness.player.instance.hideGameObjectTemporarily).toHaveBeenCalledWith(wheat, 30);
        });

        it('frees the player again', () => {
            expect(harness.delayManager.isDelayed()).toBe(false);
        });
    });

    describe('walking away during the delay', () => {
        beforeEach(async () => {
            pick('Wheat');
            harness.walkAway();
            await harness.advance(1);
        });

        it('still picks, since the delay ignores the input', () => {
            expect(harness.carried()).toEqual([gameId('rs:grain')]);
        });
    });

    describe('with no room for it', () => {
        it.each([
            ['Wheat', "You can't carry any more grain."],
            ['Onion', "You don't have room for this onion."],
            ['Potato', "You don't have room for this potato."],
            ['Cabbage', "You don't have room for this cabbage."],
            ['Flax', "You can't carry any more flax."],
        ])('leaves the %s where it grows, and says so', async (name, line) => {
            Object.assign(harness.player.inventory, { isFull: () => true });
            pick(name);
            await harness.advance(1);
            expect(harness.player.sendMessage).toHaveBeenCalledWith(line);
            expect(harness.carried()).toEqual([]);
            expect(harness.player.instance.hideGameObjectTemporarily).not.toHaveBeenCalled();
        });
    });

    describe('flax', () => {
        describe('usually', () => {
            beforeEach(async () => {
                mockRoll = 0.5;
                pick('Flax', { ...wheat, objectId: 2646 });
                await harness.advance(1);
            });

            it('stays in the ground', () => {
                expect(harness.player.instance.hideGameObjectTemporarily).not.toHaveBeenCalled();
            });
        });

        describe('one time in ten', () => {
            beforeEach(async () => {
                mockRoll = 0.05;
                pick('Flax', { ...wheat, objectId: 2646 });
                await harness.advance(1);
            });

            it('is used up', () => {
                expect(harness.player.instance.hideGameObjectTemporarily).toHaveBeenCalled();
            });
        });
    });

    it.each([
        ['Wheat', true],
        ['Flax', false],
    ])('steps onto the %s: %s', (name, steps) => {
        pick(name);
        expect(jest.mocked(harness.player.walkingQueue.stepOnto).mock.calls.map(([to]) => [to.x, to.y])).toEqual(
            steps ? [[wheat.x, wheat.y]] : [],
        );
    });
});
