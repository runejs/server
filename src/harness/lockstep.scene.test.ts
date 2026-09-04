import { Scene } from './scene';
import type { Observation } from './time';

/**
 * Phase 2 of the harness design: a headless client stepped in lockstep with an in-process server.
 *
 * The whole point is that `advance(n)` lands both sides on the same tick every time, so the same scene is played
 * twice from the same seed and the two runs must agree tick for tick.
 */
describe('a headless client in lockstep with the server', () => {
    const SEED = 1337;
    const TICKS = 5;

    interface Run {
        ticksBefore: number;
        clientTickBefore: number;
        ticksAfter: number;
        clientTickAfter: number;
        positionAfter: { x: number; y: number };
        observations: Observation[];
    }

    const play = async (): Promise<Run> => {
        const scene = await Scene.create({ seed: SEED });
        try {
            scene.placePlayer({ at: { x: 3222, y: 3218 } });
            const { player, time } = await scene.begin();
            const before = await player.look();
            const ticksBefore = time.tick;
            const clientTickBefore = (await time.advance(0)).tick;

            const advanced = await time.advance(TICKS);
            const after = await player.look();

            return {
                ticksBefore,
                clientTickBefore,
                ticksAfter: time.tick,
                clientTickAfter: advanced.tick,
                positionAfter: after.self.position,
                observations: advanced.observations.map(({ tick, type }) => ({ tick, type })),
            };
        } finally {
            await scene.destroy();
        }
    };

    let first: Run;
    let second: Run;

    beforeAll(async () => {
        first = await play();
        second = await play();
    });

    describe('the placed player', () => {
        it('stands where the Director put them', () => {
            expect(first.positionAfter).toEqual({ x: 3222, y: 3218 });
        });
    });

    describe('advance(n)', () => {
        it('produces observations on every tick', () => {
            const ticksObserved = new Set(first.observations.map(observation => observation.tick));
            expect(ticksObserved.size).toBe(TICKS);
        });

        it('moves the server exactly n ticks', () => {
            expect(first.ticksAfter - first.ticksBefore).toBe(TICKS);
        });

        it('reports the same tick the server is on', () => {
            expect(first.clientTickAfter).toBe(first.ticksAfter);
        });

        it('tags every observation with a tick inside the window it advanced through', () => {
            expect(
                first.observations.every(observation => observation.tick > first.ticksBefore && observation.tick <= first.ticksAfter),
            ).toBe(true);
        });
    });

    describe('two runs from the same seed', () => {
        it('start on the same tick', () => {
            expect(second.ticksBefore).toBe(first.ticksBefore);
        });

        it('see the player on the same tile', () => {
            expect(second.positionAfter).toEqual(first.positionAfter);
        });

        it('observe the same messages on the same ticks, in the same order', () => {
            expect(second.observations).toEqual(first.observations);
        });
    });
});
