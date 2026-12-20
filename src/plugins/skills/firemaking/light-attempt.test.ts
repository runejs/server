import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { animationIds } from '@engine/world/config/animation-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import type { WorldItem } from '@engine/world/items/world-item';
import { attemptToLight } from './light-attempt';
import { lightFire } from './light-fire';

jest.mock('@engine/config/config-handler', () => ({ findItem: () => ({ gameId: 1511, name: 'Logs' }) }));
jest.mock('@engine/util/rng', () => ({ random: () => mockRoll }));
jest.mock('./light-fire', () => ({ lightFire: jest.fn() }));
let mockRoll = 0.5;

const createLighter = () => {
    const harness = createPlayerHarness();
    Object.assign(harness.player.skills, { firemaking: { level: 1 } });
    const log = { itemId: 1511, removed: false } as WorldItem;
    return { ...harness, log };
};

describe('lighting a log', () => {
    let lighter: ReturnType<typeof createLighter>;

    beforeEach(() => {
        jest.clearAllMocks();
        lighter = createLighter();
    });

    describe('when the tinderbox catches at the first chance', () => {
        beforeEach(() => {
            // Two rolls per attempt: the first is scaled by the log level, the second by the margin above it, so a
            // roll that always lands the same way lights at once.
            // Started between ticks, as by a tinderbox used on logs held: the rubbing counts from the coming tick
            mockRoll = 0.5;
            attemptToLight(lighter.player, lighter.log);
        });

        it('starts rubbing with the animation and the sound', () => {
            expect(lighter.player.playAnimation).toHaveBeenCalledWith(animationIds.lightingFire);
            expect(lighter.player.playSound).toHaveBeenCalledWith(soundIds.lightingFire);
        });

        it('does not catch before the minimum rubbing', async () => {
            await lighter.advance(11);

            expect(lighter.player.playSound).not.toHaveBeenCalledWith(soundIds.fireLit);
        });

        it('catches on the tick after the minimum, and holds the player', async () => {
            await lighter.advance(12);

            expect(lighter.player.playSound).toHaveBeenCalledWith(soundIds.fireLit);
            expect(lighter.delayManager.isDelayed()).toBe(true);
            expect(lightFire).not.toHaveBeenCalled();
        });

        it('lights the fire three ticks after catching', async () => {
            await lighter.advance(15);

            expect(lightFire).toHaveBeenCalledWith(lighter.player, lighter.player.position, lighter.log, 40);
            expect(lighter.delayManager.isDelayed()).toBe(false);
        });
    });

    describe('when the player walks off while rubbing', () => {
        it('gives up without a fire', async () => {
            mockRoll = 0.5;
            attemptToLight(lighter.player, lighter.log);

            await lighter.advance(5);
            lighter.walkAway();
            await lighter.advance(20);

            expect(lightFire).not.toHaveBeenCalled();
            expect(lighter.player.stopAnimation).toHaveBeenCalled();
        });
    });

    describe('when the log is picked up', () => {
        it('gives up without a fire', async () => {
            mockRoll = 0.5;
            attemptToLight(lighter.player, lighter.log);

            await lighter.advance(3);
            lighter.log.removed = true;
            await lighter.advance(20);

            expect(lightFire).not.toHaveBeenCalled();
        });
    });
});
