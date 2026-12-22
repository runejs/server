import { IntervalTickDriver, ManualTickDriver } from './tick-driver';

describe('ManualTickDriver', () => {
    describe('before start()', () => {
        const driver = new ManualTickDriver();

        it('reports itself as not started', () => {
            expect(driver.started).toBe(false);
        });

        it('refuses to advance', async () => {
            await expect(driver.advance()).rejects.toThrow('has not been started');
        });
    });

    describe('after start()', () => {
        let driver: ManualTickDriver;
        let ticks: number;

        beforeEach(() => {
            driver = new ManualTickDriver();
            ticks = 0;
            driver.start(async () => {
                ticks++;
            });
        });

        it('has not ticked on its own', () => {
            expect(ticks).toBe(0);
        });

        describe('advance()', () => {
            it('runs exactly one tick by default', async () => {
                await driver.advance();
                expect(ticks).toBe(1);
            });

            it('runs exactly the requested number of ticks', async () => {
                await driver.advance(7);
                expect(ticks).toBe(7);
            });

            it('runs ticks strictly one after another', async () => {
                let overlapping = false;
                let inFlight = 0;
                driver.start(async () => {
                    inFlight++;
                    if (inFlight > 1) {
                        overlapping = true;
                    }
                    await new Promise<void>(resolve => setImmediate(resolve));
                    inFlight--;
                });
                await driver.advance(5);
                expect(overlapping).toBe(false);
            });

            it('lets promise continuations from a tick settle before the next tick', async () => {
                const order: string[] = [];
                driver.start(async () => {
                    order.push('tick');
                    Promise.resolve().then(() => order.push('continuation'));
                });
                await driver.advance(2);
                expect(order).toEqual(['tick', 'continuation', 'tick', 'continuation']);
            });
        });

        describe('after stop()', () => {
            beforeEach(() => {
                driver.stop();
            });

            it('reports itself as not started', () => {
                expect(driver.started).toBe(false);
            });

            it('refuses to advance', async () => {
                await expect(driver.advance()).rejects.toThrow('has not been started');
            });
        });
    });
});

describe('IntervalTickDriver', () => {
    it('goes on ticking after a tick that fails', async () => {
        let ticks = 0;
        const driver = new IntervalTickDriver(5);
        driver.start(async () => {
            ticks++;
            if (ticks === 2) {
                throw new Error('one bad tick');
            }
        });
        await new Promise(resolve => setTimeout(resolve, 200));
        driver.stop();
        expect(ticks).toBeGreaterThan(3);
    });
});
