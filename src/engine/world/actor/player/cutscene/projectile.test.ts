import { projectileFlight } from './projectile';

describe("a cutscene projectile's flight", () => {
    it("flies a tick from the moment it is sent, at a spell's angle and offset, when the step gives no timing", () => {
        expect(projectileFlight({ from: 'merlin', to: 'knight', gfx: 91 })).toEqual({
            startHeight: 43,
            endHeight: 43,
            delay: 0,
            duration: 30,
            slope: 16,
            offset: 64,
        });
        expect(projectileFlight({ from: 'merlin', to: 'knight', gfx: 91, ticks: 2 }).duration).toBe(60);
    });

    it("sends RuneScript's delay, duration, peak and arc as given, as delay, duration, slope and offset (Ikov's fire warrior: 76, 130, 32, 128)", () => {
        expect(
            projectileFlight({
                from: 'warrior',
                to: { x: 2646, y: 9870 },
                gfx: 133,
                startHeight: 31,
                endHeight: 31,
                delay: 76,
                duration: 130,
                slope: 32,
                offset: 128,
            }),
        ).toEqual({ startHeight: 31, endHeight: 31, delay: 76, duration: 130, slope: 32, offset: 128 });
    });

    it('counts ticks of flight after the delay when there is no duration', () => {
        expect(projectileFlight({ from: 'merlin', to: 'knight', gfx: 91, delay: 20, ticks: 2 }).duration).toBe(80);
    });
});
