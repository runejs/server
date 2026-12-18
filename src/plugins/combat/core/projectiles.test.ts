import { ARROW, SPELL, THROWN, flightCycles, flightTicks, spellProfile } from './projectiles';

/**
 * Projectile flights, as 2004scape's procs time them: delay, length and a step a tile, in 20 ms cycles; a hit lands in
 * the flight's whole ticks.
 */
describe('a projectile flight', () => {
    it("times an arrow's hit as the old ranged formula did, at every distance in range", () => {
        const ticks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(distance => flightTicks(flightCycles(ARROW, distance)));
        expect(ticks).toEqual([1, 1, 2, 2, 2, 2, 2, 2, 3, 3]);
    });

    it('lands a thrown weapon sooner than an arrow at three to five tiles', () => {
        expect([3, 4, 5].map(distance => flightTicks(flightCycles(THROWN, distance)))).toEqual([1, 1, 1]);
        expect(flightTicks(flightCycles(THROWN, 6))).toBe(2);
    });

    it("flies a spell 46 cycles and ten a tile, as 2004scape's strike spells do", () => {
        expect(flightCycles(SPELL, 1)).toBe(56);
        expect(flightCycles(SPELL, 6)).toBe(106);
    });

    it('flies each spell as its own row says', () => {
        expect(spellProfile('rs:wind_strike')).toBe(SPELL);
        expect(spellProfile('rs:confuse').startHeight).toBe(36);
        expect(spellProfile('rs:bind').endHeight).toBe(0);
        expect(flightCycles(spellProfile('rs:crumble_undead'), 2)).toBe(56);
        expect(spellProfile('rs:ice_barrage')).toBe(SPELL);
    });

    it('flies Tele Block the same 85 cycles at any distance, as five live casts at one, five and six tiles did', () => {
        for (const distance of [1, 5, 6, 10]) {
            expect(flightCycles(spellProfile('rs:tele_block'), distance)).toBe(85);
        }
        expect(flightTicks(85)).toBe(2);
    });
});
