import { DamageType, UpdateFlags } from './update-flags';

describe('update flags', () => {
    let flags: UpdateFlags;

    beforeEach(() => {
        flags = new UpdateFlags();
    });

    describe('with no hit', () => {
        it('should need no update block', () => {
            expect(flags.updateBlockRequired).toBe(false);
        });
    });

    describe('with one hit this tick', () => {
        let slot: string | null;

        beforeEach(() => {
            slot = flags.addDamage(3, DamageType.DAMAGE, 7, 10);
        });

        it('should take the first slot', () => {
            expect(slot).toBe('first');
            expect(flags.damage).toEqual({ damageDealt: 3, damageType: DamageType.DAMAGE, remainingHitpoints: 7, maxHitpoints: 10 });
            expect(flags.secondaryDamage).toBeNull();
        });

        it('should need an update block', () => {
            expect(flags.updateBlockRequired).toBe(true);
        });
    });

    describe('with two hits this tick', () => {
        let slot: string | null;

        beforeEach(() => {
            flags.addDamage(3, DamageType.DAMAGE, 7, 10);
            slot = flags.addDamage(0, DamageType.NO_DAMAGE, 7, 10);
        });

        it('should take the second slot', () => {
            expect(slot).toBe('second');
            expect(flags.secondaryDamage?.damageDealt).toBe(0);
        });

        it('should refuse a third', () => {
            expect(flags.addDamage(1, DamageType.DAMAGE, 6, 10)).toBeNull();
        });

        it('should clear both on reset', () => {
            flags.reset();

            expect(flags.damage).toBeNull();
            expect(flags.secondaryDamage).toBeNull();
            expect(flags.updateBlockRequired).toBe(false);
        });
    });
});
