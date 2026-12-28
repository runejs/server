import type { ItemDetails } from '@engine/config/item-config';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { timerTicks } from '@engine/world/actor/player/timer';
import { attackStyleTables, weaponStyleOf } from './attack-styles';
import { combatStateOf, inCombat } from './combat-state';
import { playFightSound } from './sounds';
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

/** How a special looks and sounds as it is made. */
export interface SpecialShow {
    animation: number;
    graphic: number;
    // The graphic's height, 96 unless it says otherwise
    height?: number;
    // The graphic is on whom it strikes, not on the attacker (the abyssal whip's)
    onTarget?: boolean;
    sound: number;
    // What a player it strikes hears, when it is not the same
    targetHears?: number;
}

const GRAPHIC_HEIGHT = 96;

/**
 * Shows a special: its animation and graphic, and its sound to the attacker and to a player it strikes. An NPC cries out as the hit
 * lands, as from any blow (hits.ts). Recorded in OSRS: 63 of 63 of the dragon dagger's, 42 of 42 of the battleaxe's and 20 of 20
 * of the halberd's have theirs, in the tick of the animation; the others' are Lost City 377's (specwep.rs2, specs/).
 */
export const showSpecial = (attacker: Player, target: Actor | null, show: SpecialShow): void => {
    attacker.playAnimation(show.animation);
    const wearer = show.onTarget && target ? target : attacker;
    wearer.playGraphics({ id: show.graphic, delay: 0, height: show.height ?? GRAPHIC_HEIGHT });
    playFightSound([attacker], show.sound);
    if (!target) {
        return;
    }
    playFightSound([target], show.targetHears ?? show.sound);
};

const handlers = new Map<string, SpecialAttackHandler>();

// Specials that do not wait for the attack timer
const betweenSwings = new Set<string>();

/** `options.betweenSwings`: it is made as soon as it is armed and the target in reach, however lately its attacker struck. */
export const registerSpecialAttack = (key: string, handler: SpecialAttackHandler, options: { betweenSwings?: boolean } = {}): void => {
    handlers.set(key, handler);
    if (options.betweenSwings) {
        betweenSwings.add(key);
    } else {
        betweenSwings.delete(key);
    }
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

/** Content's refusal of special attacks where the player is, as the line that says so, or undefined to let them be (a duel). */
export type SpecialRule = (player: Player) => string | undefined;

const specialRules = new Map<string, SpecialRule>();

/** Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const setSpecialRule = (name: string, rule: SpecialRule): void => {
    specialRules.set(name, rule);
};

/** Whether a rule refuses the player's special, saying so and disarming it. */
const specialRefused = (player: Player): boolean => {
    for (const rule of specialRules.values()) {
        const refusal = rule(player);
        if (refusal !== undefined) {
            player.sendMessage(refusal);
            setSpecialArmed(player, false);
            return true;
        }
    }
    return false;
};

/** Whether the player has a special armed that is made between swings, and the energy for it. */
export const strikesBetweenSwings = (player: Player): boolean => {
    const special = isSpecialArmed(player) ? specialOf(wieldedWeapon(player)) : undefined;
    return special !== undefined && betweenSwings.has(special.key) && specialEnergyOf(player) >= special.energy * 10;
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
 * other special of a weapon that has one. One that is made between swings asks for a fight: "You're not fighting anything." on four films with the
 * granite maul (tASWhjUt8wg, 23 March 2006, 0:37; RthhbKLkkfw, 8 May 2006; D7gdFGAWAOU, 23 September 2006; rx_jEFVtrHs, 19 December 2006).
 *
 * UNVERIFIED (FL-5): that it is not armed then, which is how Lost City 377 reads the first of them (specwep.rs2). A film of the bar as the line
 * comes would settle it.
 */
export const toggleSpecial = async (player: Player): Promise<void> => {
    const special = specialOf(wieldedWeapon(player));
    if (!special || specialRefused(player)) {
        return;
    }
    const instant = instantHandlers.get(special.key);
    if (instant) {
        if (spendSpecialEnergy(player, special)) {
            await instant(player);
        }
        return;
    }
    if (betweenSwings.has(special.key) && !isSpecialArmed(player) && combatStateOf(player).target === null && !inCombat(player)) {
        player.sendMessage("You're not fighting anything.");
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
    if (!isSpecialArmed(player) || specialRefused(player)) {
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
 * Brings the energy back a tenth every fifty ticks, for as long as the player is in the world, whatever they are at.
 */
export const regenerateSpecialEnergy = async (player: Player): Promise<void> => {
    if (regenerating.has(player)) {
        return;
    }
    regenerating.add(player);
    try {
        while (true) {
            try {
                await timerTicks(player, SPECIAL_REGENERATION_TICKS, 'goes on');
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
