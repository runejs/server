/**
 * The combat formulas, as documented for OSRS and shared with the 2006 game they descend from. Pure functions
 * over levels and bonuses; who supplies the numbers is the strategies' business.
 *
 * @see https://oldschool.runescape.wiki/w/Combat_formula
 */

/**
 * A player's effective level: the level under any prayer, plus the stance bonus, plus the eight every player has.
 */
export const effectiveLevel = (level: number, stanceBonus: number, prayerMultiplier = 1): number =>
    Math.floor(level * prayerMultiplier) + stanceBonus + 8;

/**
 * An NPC's effective level: nine more than the level, and no stance.
 */
export const npcEffectiveLevel = (level: number): number => level + 9;

/**
 * The attack or defence roll: an effective level against an equipment bonus.
 */
export const roll = (effectiveLevel: number, bonus: number): number => effectiveLevel * (bonus + 64);

/**
 * The chance that an attack roll beats a defence roll.
 */
export const hitChance = (attackRoll: number, defenceRoll: number): number => {
    if (attackRoll > defenceRoll) {
        return 1 - (defenceRoll + 2) / (2 * (attackRoll + 1));
    }
    return attackRoll / (2 * (defenceRoll + 1));
};

/**
 * The most a melee swing can take off, from an effective strength level and a strength bonus.
 */
export const maxHit = (effectiveStrength: number, strengthBonus: number): number =>
    Math.floor(0.5 + (effectiveStrength * (strengthBonus + 64)) / 640);

/**
 * How many ticks after the swing a hit lands. Melee is immediate; a projectile takes longer the further it flies.
 */
export const meleeHitDelay = (): number => 0;
export const rangedHitDelay = (distance: number): number => 1 + Math.floor((3 + distance) / 6);
export const magicHitDelay = (distance: number): number => 1 + Math.floor((1 + distance) / 3);

/**
 * Multiplies a list of modifiers together; an empty list changes nothing.
 */
export const product = (multipliers: number[]): number => multipliers.reduce((a, b) => a * b, 1);
