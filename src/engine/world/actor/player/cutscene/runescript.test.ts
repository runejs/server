import { camLookAt, camMoveTo, camReset, camShake, rsCoord } from './runescript';
import { Step } from './schema';

describe("RuneScript's camera commands as cutscene steps", () => {
    it('reads a coordinate literal as level, map square and tile', () => {
        expect(rsCoord('0_40_49_45_24')).toEqual({ x: 40 * 64 + 45, y: 49 * 64 + 24, level: 0 });
        expect(rsCoord('2_50_52_0_63')).toEqual({ x: 3200, y: 3391, level: 2 });
        expect(() => rsCoord('0_40_49_64_0')).toThrow();
        expect(() => rsCoord('3227,3369')).toThrow();
    });

    it("keeps cam_moveto's and cam_lookat's rates as the speed, and a rate2 of 100 or more as at once", () => {
        expect(camMoveTo(2, '0_40_49_43_26', 270, 1, 1)).toEqual({
            at: 2,
            camera: { moveTo: { x: 2603, y: 3162, height: 270 }, speed: { base: 1, scale: 1 } },
        });
        expect(camLookAt(0, '0_40_49_43_17', 200, 0, 100)).toEqual({ at: 0, camera: { lookAt: { x: 2603, y: 3153, height: 200 } } });
    });

    it('keeps the rates of a snap, which the client turns by afterwards (Ikov: 100, 232)', () => {
        const snap = camMoveTo(0, '0_41_154_17_12', 1000, 100, 232);
        expect(snap).toEqual({ at: 0, camera: { moveTo: { x: 2641, y: 9868, height: 1000 }, speed: { base: 100, scale: 232 } } });
        expect(Step.safeParse(snap).success).toBe(true);
        expect(camLookAt(0, '0_41_154_22_14', 50, 0, 232)).toMatchObject({ camera: { speed: { base: 0, scale: 232 } } });
    });

    it("keeps cam_shake's numbers, the axis by the client's order", () => {
        expect(camShake(3, 4, 0, 30, 2)).toEqual({ at: 3, shake: { axis: 'pitch', jitter: 0, amplitude: 30, frequency: 2 } });
        expect(() => camShake(0, 5, 0, 0, 0)).toThrow();
    });

    it('makes steps the cutscene format takes', () => {
        for (const step of [
            camMoveTo(0, '0_40_49_45_24', 270, 0, 100),
            camLookAt(1, '0_40_49_43_15', 270, 2, 1),
            camShake(2, 0, 1, 2, 3),
            camReset(4),
        ]) {
            expect(Step.safeParse(step).success).toBe(true);
        }
    });
});
