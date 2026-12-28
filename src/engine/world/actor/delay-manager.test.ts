import type { Actor } from '@engine/world/actor/actor';
import { DelayManager, DelayType } from '@engine/world/actor/delay-manager';
import { turnClock } from '@engine/world/actor/tick-queue';
import { createMockActor, flushPromises, track } from '@engine/world/actor/utils/_testing';

describe('DelayManager', () => {
    let actor: Actor;
    let delayManager: DelayManager;

    beforeEach(() => {
        ({ actor } = createMockActor('player'));
        delayManager = new DelayManager(actor);
    });

    describe('when newly created', () => {
        it('should not be delayed', () => {
            expect(delayManager.isDelayed()).toBe(false);
        });

        it('should have no delay type', () => {
            expect(delayManager.getDelayType()).toBeNull();
        });
    });

    describe('when applying an arrive delay', () => {
        beforeEach(() => {
            delayManager.applyArriveDelay();
        });

        it('should delay the actor', () => {
            expect(delayManager.isDelayed()).toBe(true);
        });

        it('should last a single tick', () => {
            expect(delayManager.getRemainingTicks()).toBe(1);
        });

        it('should report the arrive type', () => {
            expect(delayManager.getDelayType()).toBe(DelayType.ARRIVE);
        });

        describe('and a tick passes', () => {
            beforeEach(() => {
                delayManager.tick();
            });

            it('should no longer be delayed', () => {
                expect(delayManager.isDelayed()).toBe(false);
            });

            it('should clear the delay type', () => {
                expect(delayManager.getDelayType()).toBeNull();
            });
        });

        describe('and a script awaits it', () => {
            it('should resume the tick the delay ends', async () => {
                const resumed = track(delayManager.applyArriveDelay());

                delayManager.tick();
                await flushPromises();

                expect(resumed.resolved).toBe(true);
            });
        });

        describe('and another arrive delay is applied', () => {
            it('should not extend the existing delay', () => {
                delayManager.applyArriveDelay();

                expect(delayManager.getRemainingTicks()).toBe(1);
            });
        });
    });

    describe('when applying a normal delay', () => {
        beforeEach(() => {
            delayManager.applyDelay(3);
        });

        it('should delay the actor for the given ticks', () => {
            expect(delayManager.getRemainingTicks()).toBe(3);
        });

        it('should report the normal type', () => {
            expect(delayManager.getDelayType()).toBe(DelayType.NORMAL);
        });

        it('should count down one tick at a time', () => {
            delayManager.tick();
            delayManager.tick();

            expect(delayManager.getRemainingTicks()).toBe(1);
        });

        it('should stay delayed until the final tick elapses', () => {
            delayManager.tick();
            delayManager.tick();
            delayManager.tick();

            expect(delayManager.isDelayed()).toBe(false);
        });

        describe('and an arrive delay is applied on top', () => {
            it('should be ignored', () => {
                delayManager.applyArriveDelay();

                expect(delayManager.getDelayType()).toBe(DelayType.NORMAL);
            });
        });

        describe('and a longer normal delay is applied on top', () => {
            it('should extend to the longer delay', () => {
                delayManager.applyDelay(10);

                expect(delayManager.getRemainingTicks()).toBe(10);
            });
        });

        describe('and a shorter normal delay is applied on top', () => {
            it('should keep the longer delay', () => {
                delayManager.applyDelay(1);

                expect(delayManager.getRemainingTicks()).toBe(3);
            });
        });
    });

    describe('when applying a zero tick delay', () => {
        beforeEach(() => {
            delayManager.applyDelay(0);
        });

        it('should not delay the actor', () => {
            expect(delayManager.isDelayed()).toBe(false);
        });

        it('should not leave a delay type behind', () => {
            expect(delayManager.getDelayType()).toBeNull();
        });

        it('should still allow a later arrive delay', () => {
            delayManager.applyArriveDelay();

            expect(delayManager.getDelayType()).toBe(DelayType.ARRIVE);
        });
    });

    describe('a script awaiting its delay', () => {
        it('should not resume while ticks remain', async () => {
            const resumed = track(delayManager.applyDelay(2));

            delayManager.tick();
            await flushPromises();

            expect(resumed.resolved).toBe(false);
        });

        it('should resume the tick the delay ends', async () => {
            const resumed = track(delayManager.applyDelay(2));

            delayManager.tick();
            delayManager.tick();
            await flushPromises();

            expect(resumed.resolved).toBe(true);
        });

        it('should resume at once for a zero tick delay', async () => {
            const resumed = track(delayManager.applyDelay(0));

            await flushPromises();

            expect(resumed.resolved).toBe(true);
        });

        it('should wait for the longer delay when one is applied on top', async () => {
            const resumed = track(delayManager.applyDelay(1));
            delayManager.applyDelay(3);

            delayManager.tick();
            await flushPromises();

            expect(resumed.resolved).toBe(false);
        });

        it('should resume when a zero tick delay cuts the current one short', async () => {
            const resumed = track(delayManager.applyDelay(5));
            delayManager.applyDelay(0);

            await flushPromises();

            expect(resumed.resolved).toBe(true);
        });

        it('should be rejected when the actor is destroyed', async () => {
            const resumed = track(delayManager.applyDelay(5));

            delayManager.destroy();
            await flushPromises();

            expect(resumed.rejected).toBe(true);
            expect(delayManager.isDelayed()).toBe(false);
        });
    });

    describe("a hold on what is in the player's hands", () => {
        const heldFor = (ticks: number): boolean[] =>
            Array.from({ length: ticks }, () => {
                const isHeld = delayManager.holdsHands();
                delayManager.tick();
                return isHeld;
            });

        it("lasts as long as a script's delay", () => {
            void delayManager.applyDelay(3);
            expect(heldFor(4)).toEqual([true, true, true, false]);
        });

        it('is none in a stun, in which one eats', () => {
            void delayManager.applyStun(3);
            expect(delayManager.isDelayed()).toBe(true);
            expect(heldFor(3)).toEqual([false, false, false]);
        });

        it('begins with the script, not with the tick between the last step and what is walked up to', () => {
            void delayManager.applyArriveDelay(1);
            expect(heldFor(2)).toEqual([false, false]);
            void delayManager.applyArriveDelay(2);
            expect(heldFor(3)).toEqual([false, true, false]);
        });

        it("is a script's from the start when one delays in the tick of an arrival", () => {
            void delayManager.applyArriveDelay(1);
            void delayManager.applyDelay(2);
            expect(heldFor(3)).toEqual([true, true, false]);
        });
    });

    describe('when ticking without a delay', () => {
        it('should not drop below zero', () => {
            delayManager.tick();
            delayManager.tick();

            expect(delayManager.getRemainingTicks()).toBe(0);
        });
    });

    describe('when destroyed with a hold nobody waits on', () => {
        it('should leave no unhandled rejection, and still reject for one who waits', async () => {
            const unhandled: unknown[] = [];
            const onUnhandled = (reason: unknown): void => {
                unhandled.push(reason);
            };
            process.on('unhandledRejection', onUnhandled);
            try {
                delayManager.applyDelay(3);
                const awaited = delayManager.whenFree();
                delayManager.destroy();
                await expect(awaited).rejects.toBe('Actor destroyed');
                await new Promise(resolve => setImmediate(resolve));
                expect(unhandled).toEqual([]);
            } finally {
                process.off('unhandledRejection', onUnhandled);
            }
        });
    });

    describe("when a script delays as 2004Scape's p_delay", () => {
        /** The countdowns the actor takes until the script resumes. */
        const countdownsUntilResumed = async (resumed: { resolved: boolean }): Promise<number> => {
            let countdowns = 0;
            while (!resumed.resolved && countdowns < 20) {
                turnClock.tick++;
                turnClock.inProgress = true;
                delayManager.tick();
                turnClock.inProgress = false;
                countdowns++;
                await flushPromises();
            }
            return countdowns;
        };

        beforeEach(() => {
            turnClock.tick = 5;
            turnClock.inProgress = false;
        });

        afterEach(() => {
            turnClock.tick = 0;
            turnClock.inProgress = false;
        });

        it('resumes n + 1 ticks on, run in its own turn after the countdown', async () => {
            turnClock.inProgress = true;
            delayManager.tick();
            const resumed = track(delayManager.scriptDelay(7));
            turnClock.inProgress = false;

            expect(await countdownsUntilResumed(resumed)).toBe(8);
        });

        it('is held through the coming countdown too, run between ticks: that is its own tick', async () => {
            const resumed = track(delayManager.scriptDelay(7));

            expect(await countdownsUntilResumed(resumed)).toBe(9);
        });

        it('is held through the coming countdown too, run in a tick before its turn', async () => {
            delayManager.tick();
            turnClock.tick++;
            turnClock.inProgress = true;
            const resumed = track(delayManager.scriptDelay(0));
            delayManager.tick();
            turnClock.inProgress = false;
            await flushPromises();

            expect(resumed.resolved).toBe(false);
            expect(await countdownsUntilResumed(resumed)).toBe(1);
        });
    });

    describe('when stunned', () => {
        afterEach(() => {
            turnClock.inProgress = false;
        });

        it('should hold the feet a tick longer than the hands, asked in a turn or by a click before it', () => {
            void delayManager.applyStun(3);
            const held: [boolean, boolean][] = [];
            for (let tick = 1; tick <= 3; tick++) {
                // A click, and the turn it is played in: the same answer
                const clicked: [boolean, boolean] = [delayManager.isDelayed(), delayManager.holdsFeet()];
                turnClock.inProgress = true;
                delayManager.tick();
                expect([delayManager.isDelayed(), delayManager.holdsFeet()]).toEqual(clicked);
                turnClock.inProgress = false;
                held.push(clicked);
            }
            expect(held).toEqual([
                [true, true],
                [false, true],
                [false, false],
            ]);
        });

        it("should not shorten a script's delay already running", () => {
            void delayManager.applyDelay(5);
            void delayManager.applyStun(2);
            expect(delayManager.getDelayType()).toBe(DelayType.NORMAL);
            expect(delayManager.getRemainingTicks()).toBe(5);
        });

        it("should end by itself, and so should a script's delay begun during it", async () => {
            const free = track(delayManager.applyStun(4));
            void delayManager.applyDelay(2);
            delayManager.tick();
            expect(delayManager.getDelayType()).toBe(DelayType.NORMAL);
            delayManager.tick();
            expect(delayManager.getDelayType()).toBe(DelayType.STUN);
            expect(delayManager.getRemainingTicks()).toBe(2);
            delayManager.tick();
            // Only the stun is left, and it ends in the coming tick
            expect(delayManager.holdsFeet()).toBe(false);
            await flushPromises();
            expect(free.resolved).toBe(false);
            delayManager.tick();
            await flushPromises();
            expect(free.resolved).toBe(true);
            expect(delayManager.getDelayType()).toBeNull();
        });
    });
});
