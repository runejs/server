import type { CombatType } from '@engine/action/pipe/combat-modifier.action';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import * as table from '../../../../data/config/prayers.json';
import { restartHitpointsRegeneration, restartStatRegeneration } from '../core/regeneration';

/**
 * A skill a prayer scales, and what other prayers of the same group it turns off.
 */
export type PrayerBoostSkill = 'attack' | 'strength' | 'defence' | 'ranged' | 'magic';

export interface Prayer {
    key: string;
    name: string;
    // The child of the prayer tab that toggles it
    button: number;
    // The varp the client reads to show it lit
    varp: number;
    level: number;
    // The drain effect: what it adds to the drain counter each tick, before the timer's factor of five
    drain: number;
    // Prayers of one group are exclusive: turning one on turns the others off
    group: string;
    // Its own sound as it is turned on (plans/server/review/prayer.md PR-13..PR-36, Jagex's names)
    sound: number;
    boost?: { skill: PrayerBoostSkill; multiplier: number };
    protects?: CombatType;
    effect?: 'rapid_restore' | 'rapid_heal' | 'protect_item' | 'retribution' | 'redemption' | 'smite';
    // The sprite the client draws over the head while it is on
    headIcon?: number;
}

const config = table as unknown as { widget: number; prayers: Prayer[] };

export const PRAYER_WIDGET = config.widget;
export const prayers: readonly Prayer[] = config.prayers;

export const prayerByKey = (key: string): Prayer | undefined => prayers.find(prayer => prayer.key === key);
export const prayerByButton = (button: number): Prayer | undefined => prayers.find(prayer => prayer.button === button);

/**
 * How often the drain timer runs, and how much of the drain effect each run adds: the game's timer is five ticks
 * and adds the effect five times over. It is a normal timer, so it waits behind a modal interface and a delay.
 */
export const DRAIN_INTERVAL_TICKS = 5;

/**
 * The drain resistance everyone has before their prayer bonus counts.
 */
export const BASE_DRAIN_RESISTANCE = 60;

/**
 * What a player is praying and how far the drain counter has run. Lives in the player's metadata; nothing
 * of it is saved, since logging out ends every prayer.
 *
 * The drain timer is identified by its run number. Turning the last prayer off clears the timer, and the next
 * activation starts a fresh one: a prayer flicked off and on again inside the five ticks never drains, as it
 * never did.
 */
export interface PrayerState {
    active: Set<string>;
    drainCounter: number;
    // Zero when no timer is running
    drainRun: number;
}

let drainRuns = 0;

export const prayerStateOf = (player: Player): PrayerState => {
    if (!player.metadata.prayers) {
        player.metadata.prayers = { active: new Set(), drainCounter: 0, drainRun: 0 };
    }
    return player.metadata.prayers;
};

export const isPraying = (player: Player, key: string): boolean => prayerStateOf(player).active.has(key);

export const activePrayers = (player: Player): Prayer[] => prayers.filter(prayer => prayerStateOf(player).active.has(prayer.key));

/**
 * The multiplier a player's prayers give a skill: 1.05, 1.1 or 1.15, or one with nothing on.
 */
export const prayerMultiplier = (player: Player, skill: PrayerBoostSkill): number => {
    for (const prayer of activePrayers(player)) {
        if (prayer.boost?.skill === skill) {
            return prayer.boost.multiplier;
        }
    }
    return 1;
};

/**
 * Whether the player's protection prayer covers attacks of this kind.
 */
export const protectsFrom = (player: Player, combatType: CombatType): boolean =>
    activePrayers(player).some(prayer => prayer.protects === combatType);

export const drainResistance = (player: Player): number =>
    Math.max(BASE_DRAIN_RESISTANCE, BASE_DRAIN_RESISTANCE + 2 * (player.bonuses.skill.prayer ?? 0));

const showPrayer = (player: Player, prayer: Prayer, on: boolean): void => {
    player.outgoingPackets.updateClientConfig(prayer.varp, on ? 1 : 0);
};

const showHeadIcon = (player: Player): void => {
    const overhead = activePrayers(player).find(prayer => prayer.headIcon !== undefined);
    const icon = overhead?.headIcon ?? -1;
    if (player.headIcon !== icon) {
        player.headIcon = icon;
        player.updateFlags.appearanceUpdateRequired = true;
    }
};

/**
 * Rapid Heal and Rapid Restore halve the regeneration timers, and those restart the moment they are toggled.
 */
const applyEffectTimers = (player: Player, prayer: Prayer): void => {
    if (prayer.effect === 'rapid_heal') {
        restartHitpointsRegeneration(player);
    } else if (prayer.effect === 'rapid_restore') {
        restartStatRegeneration(player);
    }
};

/** `cancel_prayer`, `prayer_drain`, `prayer_recharge`, `prayer_boost` (plans/server/review/prayer.md PR-37, -41, -9, -11). */
const CANCEL_SOUND = 2663;
const DRAINED_SOUND = 2672;
const RECHARGE_SOUND = 2674;
const BOOST_SOUND = 2671;

/**
 * Groups a group also turns off, besides its own: an Eye prayer the Mystic, Strength and Attack ones; a Mystic prayer
 * the Eye, Strength and Attack ones; a Strength or Attack prayer the Eye and Mystic ones (plans/server/review/prayer.md
 * PR-14..17, PR-24/25, PR-32/33).
 */
const ALSO_EXCLUDES: Record<string, string[]> = {
    ranged: ['magic', 'strength', 'attack'],
    magic: ['ranged', 'strength', 'attack'],
    strength: ['ranged', 'magic'],
    attack: ['ranged', 'magic'],
};
const excludes = (prayer: Prayer, other: Prayer): boolean =>
    other.key !== prayer.key && (other.group === prayer.group || (ALSO_EXCLUDES[prayer.group] ?? []).includes(other.group));

/**
 * Turns a prayer off. Quiet: the tab and the head reflect it, nothing is said. The drain timer is cleared
 * with the last prayer; the counter keeps whatever it has run up. A prayer the player clicks off makes the cancel
 * sound (`togglePrayer`); one another turns off, or the drain ends, does not.
 */
export const deactivatePrayer = (player: Player, prayer: Prayer): void => {
    const state = prayerStateOf(player);
    if (!state.active.delete(prayer.key)) {
        return;
    }
    showPrayer(player, prayer, false);
    showHeadIcon(player);
    applyEffectTimers(player, prayer);
    if (state.active.size === 0) {
        state.drainRun = 0;
    }
};

export const deactivateAllPrayers = (player: Player): void => {
    for (const prayer of activePrayers(player)) {
        deactivatePrayer(player, prayer);
    }
    const state = prayerStateOf(player);
    state.drainCounter = 0;
    state.drainRun = 0;
};

/**
 * The drain timer: every five ticks the counter gains five times the drain effect of everything active, and
 * every time it passes the resistance a point goes. At none left, every prayer ends. The run ends quietly when
 * it wakes to find it has been cleared.
 */
const drain = async (player: Player, run: number): Promise<void> => {
    const state = prayerStateOf(player);
    while (state.drainRun === run) {
        try {
            await player.tickQueue.requestTicks({ ticks: DRAIN_INTERVAL_TICKS });
        } catch {
            return;
        }
        if (state.drainRun !== run) {
            return;
        }
        const effect = activePrayers(player).reduce((sum, prayer) => sum + prayer.drain, 0);
        state.drainCounter += effect * DRAIN_INTERVAL_TICKS;
        const resistance = drainResistance(player);
        if (state.drainCounter < resistance) {
            continue;
        }
        const lost = Math.floor(state.drainCounter / resistance);
        state.drainCounter -= lost * resistance;
        takePrayerPoints(player, lost);
    }
};

/**
 * Takes prayer points, from the drain or from an effect such as Smite. As the last one goes every prayer ends with the
 * game's message; taking from none says nothing, unless a prayer is still on that something else drained the points of.
 */
export const takePrayerPoints = (player: Player, points: number): void => {
    if (player.skills.prayer.level < 1 && activePrayers(player).length === 0) {
        return;
    }
    const left = Math.max(0, player.skills.prayer.level - points);
    player.skills.setLevel(Skill.PRAYER, left);
    player.outgoingPackets.updateSkill(Skill.PRAYER, left, player.skills.prayer.exp);
    if (left === 0) {
        player.playSound(DRAINED_SOUND);
        player.sendMessage('You have run out of prayer points, you must recharge at an altar.');
        deactivateAllPrayers(player);
    }
};

/**
 * Turns a prayer on, turning off whatever it excludes, and starts the drain timer if none is running.
 * Refuses without points, saying so only when the level would otherwise allow it, and refuses below the
 * level with a message box. The client lights the button on its own, so a refusal has to put it out again.
 */
export const activatePrayer = (player: Player, prayer: Prayer): boolean => {
    if (player.skills.prayer.level < 1) {
        if (player.skills.prayer.levelForExp >= prayer.level) {
            player.sendMessage('You need to recharge your prayer at an altar.');
        }
        showPrayer(player, prayer, false);
        return false;
    }
    if (player.skills.prayer.levelForExp < prayer.level) {
        player.sendMessage(`You need a Prayer level of ${prayer.level} to use ${prayer.name}.`, true);
        showPrayer(player, prayer, false);
        return false;
    }

    const state = prayerStateOf(player);
    for (const other of activePrayers(player)) {
        if (excludes(prayer, other)) {
            deactivatePrayer(player, other);
        }
    }
    state.active.add(prayer.key);
    player.playSound(prayer.sound);
    showPrayer(player, prayer, true);
    showHeadIcon(player);
    applyEffectTimers(player, prayer);
    if (state.drainRun === 0) {
        state.drainRun = ++drainRuns;
        drain(player, state.drainRun);
    }
    return true;
};

export const togglePrayer = (player: Player, prayer: Prayer): void => {
    if (isPraying(player, prayer.key)) {
        deactivatePrayer(player, prayer);
        player.playSound(CANCEL_SOUND);
    } else {
        activatePrayer(player, prayer);
    }
};

/**
 * Prays at an altar: the points come back up to the amount, which is the level for an ordinary altar and
 * more for one that boosts.
 */
export const prayAtAltar = (player: Player, animation: number, amount = player.skills.prayer.levelForExp): void => {
    const current = player.skills.prayer.level;
    if (current >= amount) {
        player.sendMessage('You already have full prayer points.');
        return;
    }
    const boosting = current >= player.skills.prayer.levelForExp;
    player.sendMessage(boosting ? 'You boost your prayer points.' : 'You recharge your prayer points.');
    player.playAnimation(animation);
    player.playSound(boosting ? BOOST_SOUND : RECHARGE_SOUND);
    player.skills.setLevel(Skill.PRAYER, amount);
    player.outgoingPackets.updateSkill(Skill.PRAYER, amount, player.skills.prayer.exp);
};
