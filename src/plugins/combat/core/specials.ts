import type { ItemDetails } from '@engine/config/item-config';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { attackStyleTables, weaponStyleOf } from './attack-styles';
import { wieldedWeapon } from './weapons';

/**
 * The varps the combat tab reads: the energy bar in tenths of a percent, and whether the special is armed.
 */
export const SPECIAL_ENERGY_VARP = 300;
export const SPECIAL_ARMED_VARP = 301;

export const FULL_SPECIAL_ENERGY = 1000;

/**
 * Energy comes back a tenth at a time, every fifty ticks: thirty seconds a tenth, five minutes to full.
 */
export const SPECIAL_REGENERATION_TICKS = 50;
export const SPECIAL_REGENERATION_STEP = 100;

export interface SpecialAttack {
    energy: number;
    key: string;
}

/**
 * Performs a weapon's special: the animation, the graphic and the hits. It runs in the attacker's swing, with
 * the energy already taken and the special disarmed.
 */
export type SpecialAttackHandler = (attacker: Player, target: Actor) => void | Promise<void>;

const handlers = new Map<string, SpecialAttackHandler>();

export const registerSpecialAttack = (key: string, handler: SpecialAttackHandler): void => {
    handlers.set(key, handler);
};

export const specialAttackHandler = (key: string): SpecialAttackHandler | undefined => handlers.get(key);

/**
 * Performs a special that takes no swing: it happens the moment the bar is clicked, in or out of a fight, with the
 * energy already taken (Excalibur's Sanctuary, the dragon battleaxe's Rampage).
 */
export type InstantSpecialHandler = (player: Player) => void | Promise<void>;

const instantHandlers = new Map<string, InstantSpecialHandler>();

export const registerInstantSpecial = (key: string, handler: InstantSpecialHandler): void => {
    instantHandlers.set(key, handler);
};

/** True for a key a weapon's special_attack may name: a special some plugin performs, with a swing or without. */
export const isSpecialAttackKey = (key: string): boolean => handlers.has(key) || instantHandlers.has(key);

export const specialOf = (weapon: ItemDetails | null): SpecialAttack | undefined => weapon?.equipmentData?.weaponInfo?.special_attack;

export const specialEnergyOf = (player: Player): number => {
    const saved = player.savedMetadata.specialEnergy;
    return typeof saved === 'number' ? saved : FULL_SPECIAL_ENERGY;
};

export const setSpecialEnergy = (player: Player, energy: number): void => {
    const clamped = Math.max(0, Math.min(FULL_SPECIAL_ENERGY, energy));
    player.savedMetadata.specialEnergy = clamped;
    player.outgoingPackets.updateClientConfig(SPECIAL_ENERGY_VARP, clamped);
};

export const isSpecialArmed = (player: Player): boolean => player.metadata.specialArmed === true;

export const setSpecialArmed = (player: Player, armed: boolean): void => {
    player.metadata.specialArmed = armed;
    player.outgoingPackets.updateClientConfig(SPECIAL_ARMED_VARP, armed ? 1 : 0);
};

/**
 * Takes the special's energy, or says there is not enough and takes nothing.
 */
const spendSpecialEnergy = (player: Player, special: SpecialAttack): boolean => {
    const cost = special.energy * 10;
    if (specialEnergyOf(player) < cost) {
        player.sendMessage("You don't have enough power left.");
        return false;
    }
    setSpecialEnergy(player, specialEnergyOf(player) - cost);
    return true;
};

/**
 * The tab's special attack button: performs a special that takes no swing at once, and arms or disarms any
 * other special of a weapon that has one.
 */
export const toggleSpecial = async (player: Player): Promise<void> => {
    const special = specialOf(wieldedWeapon(player));
    if (!special) {
        return;
    }
    const instant = instantHandlers.get(special.key);
    if (instant) {
        if (spendSpecialEnergy(player, special)) {
            await instant(player);
        }
        return;
    }
    setSpecialArmed(player, !isSpecialArmed(player));
};

/**
 * Shows the special bar on the tab when the wielded weapon has a special, hides it otherwise, and sends what
 * the bar reads. Changing weapon disarms.
 */
export const showSpecialBar = (player: Player): void => {
    const table = attackStyleTables[weaponStyleOf(player)];
    const hasSpecial = specialOf(wieldedWeapon(player)) !== undefined;
    if (table.special) {
        player.outgoingPackets.toggleWidgetVisibility(table.widget, table.special.layer, !hasSpecial);
    }
    player.outgoingPackets.updateClientConfig(SPECIAL_ENERGY_VARP, specialEnergyOf(player));
    setSpecialArmed(player, false);
};

/**
 * Whether this swing is the special: armed, the weapon has one, a handler is registered, and the energy is
 * there. Not enough energy says so and disarms. The energy is taken and the special disarmed before the
 * handler runs, so a handler that awaits cannot be run twice.
 */
export const takeSpecial = (player: Player): SpecialAttackHandler | null => {
    if (!isSpecialArmed(player)) {
        return null;
    }
    const special = specialOf(wieldedWeapon(player));
    const handler = special ? specialAttackHandler(special.key) : undefined;
    if (!special || !handler) {
        setSpecialArmed(player, false);
        return null;
    }
    setSpecialArmed(player, false);
    return spendSpecialEnergy(player, special) ? handler : null;
};

const regenerating = new WeakSet<Player>();

/**
 * Brings the energy back a tenth every fifty ticks, for as long as the player is in the world.
 */
export const regenerateSpecialEnergy = async (player: Player): Promise<void> => {
    if (regenerating.has(player)) {
        return;
    }
    regenerating.add(player);
    try {
        while (true) {
            try {
                await player.tickQueue.requestTicks({ ticks: SPECIAL_REGENERATION_TICKS });
            } catch {
                return;
            }
            const energy = specialEnergyOf(player);
            if (energy < FULL_SPECIAL_ENERGY) {
                setSpecialEnergy(player, energy + SPECIAL_REGENERATION_STEP);
            }
        }
    } finally {
        regenerating.delete(player);
    }
};
