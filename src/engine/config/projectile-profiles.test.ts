import { npcProjectileProblems } from './npc-config';
import { ARROW, projectileProfileProblems, translateProjectileProfile } from './projectile-profiles';

/**
 * A projectile profile as a config names or gives it, mods included: a key, or every value, checked against what
 * 435's projectile packet can hold.
 */
describe('projectile profiles in config', () => {
    const captured = { start_height: 43, end_height: 31, delay: 51, length: -5, step: 10, slope: 16, offset: 64, launch_height: 92 };

    it('names a profile by key', () => {
        expect(translateProjectileProfile('arrow')).toBe(ARROW);
        expect(projectileProfileProblems('arrow', 'rs:x')).toEqual([]);
    });

    it('takes every captured value inline', () => {
        expect(translateProjectileProfile(captured)).toEqual({
            startHeight: 43,
            endHeight: 31,
            delay: 51,
            length: -5,
            step: 10,
            slope: 16,
            offset: 64,
            launchHeight: 92,
        });
    });

    it('refuses an unknown key, a missing or out-of-range value and a field it does not know', () => {
        expect(projectileProfileProblems('laser', 'rs:x')[0]).toContain('names projectile profile "laser"');
        const { slope: _slope, ...noSlope } = captured;
        expect(projectileProfileProblems(noSlope, 'rs:x')).toEqual(["rs:x's projectile profile needs slope, a whole number from 0 to 255"]);
        expect(projectileProfileProblems({ ...captured, start_height: 300 }, 'rs:x')[0]).toContain('start_height');
        expect(projectileProfileProblems({ ...captured, speed: 5 }, 'rs:x')[0]).toContain('speed, which is not a profile field');
        expect(translateProjectileProfile({ ...captured, start_height: 300 })).toBeUndefined();
    });

    it("checks an NPC's origin and every attack's profile", () => {
        expect(
            npcProjectileProblems('rs:x', {
                projectile_origin: 'centre',
                attacks: [{ type: 'ranged', projectile: { travel: 10, profile: 'thrown' } }],
            }),
        ).toEqual([]);
        expect(npcProjectileProblems('rs:x', { projectile_origin: 'middle' as never })[0]).toContain('projectile_origin is "middle"');
        expect(npcProjectileProblems('rs:x', { attacks: [{ type: 'ranged', projectile: { travel: 10, profile: 'laser' } }] })[0]).toContain(
            'laser',
        );
    });
});
