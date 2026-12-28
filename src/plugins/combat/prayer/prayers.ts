import type { CombatType } from '@engine/action/pipe/combat-modifier.action';
import type { Player } from '@engine/world/actor/player/player';
import { timerTicks } from '@engine/world/actor/player/timer';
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
 * The drain resistance everyone has before their prayer bonus counts.
 */
export const BASE_DRAIN_RESISTANCE = 60;

/**
 * What a player is praying and how far the drain counter has run. Lives in the player's metadata; nothing
 * of it is saved, since logging out ends every prayer.
 *
 * The drain is identified by its run number: turning the last prayer off ends the run, and the next activation starts
 * another. The counter stays as it was, so what a prayer has run up is paid for later, however long it is off.
 */
export interface PrayerState {
    active: Set<string>;
    // The tick each active prayer went on, which it does not pay for
    since: Map<string, number>;
    drainCounter: number;
    // Zero when no drain is running
    drainRun: number;
    // The first tick the player may protect themselves again, after an injury that keeps them from it
    injuredUntil?: number;
}

let drainRuns = 0;

export const prayerStateOf = (player: Player): PrayerState => {
    if (!player.metadata.prayers) {
        player.metadata.prayers = { active: new Set(), since: new Map(), drainCounter: 0, drainRun: 0 };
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
/** `prayer_off`: a prayer that will not go on (recorded, OSRS cap820; Lost City 377's every prayer). */
const REFUSED_SOUND = 2673;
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
 * Turns a prayer off. Quiet: the tab and the head reflect it, nothing is said. The drain ends with the last prayer; the
 * counter keeps whatever it has run up. A prayer the player clicks off makes the cancel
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
 * The drain: every tick the counter gains the drain effect of each active prayer, but for the ones that went on in that
 * tick, and when it exceeds the resistance a point goes and the counter drops by the resistance (the OSRS wiki's Prayer).
 * Recorded, not in steps of five ticks as 2004scape and Lost City 377 have it: Protect from Magic against a resistance of
 * some 62 takes a point every 5 ticks and sometimes 6 (rsprox 83, 1,534 of them). Off and on again costs one tick's worth
 * and loses nothing (rsprox 4059, 85 times: 6.6 ticks to a point over the break, 5.5 without one), so a prayer flicked on
 * for one tick is free, and one held for longer is not. It stops for nothing: not for a talk, an open bank, a teleport or their own
 * death (player/timer.ts has the counts), where Lost City 377's waits.
 */
const drain = async (player: Player, run: number): Promise<void> => {
    const state = prayerStateOf(player);
    while (state.drainRun === run) {
        try {
            await timerTicks(player, 1, 'goes on');
        } catch {
            return;
        }
        if (state.drainRun !== run) {
            return;
        }
        const now = player.tickQueue.currentTick;
        state.drainCounter += activePrayers(player)
            .filter(prayer => (state.since.get(prayer.key) ?? 0) < now)
            .reduce((sum, prayer) => sum + prayer.drain, 0);
        const resistance = drainResistance(player);
        let lost = 0;
        while (state.drainCounter > resistance) {
            state.drainCounter -= resistance;
            lost++;
        }
        if (lost > 0) {
            takePrayerPoints(player, lost);
        }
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
 * An injury that ends the player's protection prayers, and keeps them from any for some ticks. The words are recorded in OSRS: the
 * first 152 times, each as a prayer was broken, the other, to one who tries, 32 times and without a sound. The first is on film too, on
 * 17 June 2006 (YouTube, xxizkIGyjRY at 2:59).
 */
export const injure = (player: Player, ticks: number): void => {
    prayerStateOf(player).injuredUntil = player.tickQueue.currentTick + ticks;
    const broken = activePrayers(player).filter(({ protects }) => protects);
    broken.forEach(prayer => deactivatePrayer(player, prayer));
    if (broken.length > 0) {
        player.sendMessage("You've been injured and can't use protection prayers!");
    }
};

/** Content's refusal of any prayer where the player is, as the line that says so, or undefined to let them be (a duel). */
export type PrayerRule = (player: Player) => string | undefined;

const prayerRules = new Map<string, PrayerRule>();

/** Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const setPrayerRule = (name: string, rule: PrayerRule): void => {
    prayerRules.set(name, rule);
};

/**
 * Turns a prayer on, turning off whatever it excludes, and starts the drain if none is running.
 * Refuses without points, saying so only when the level would otherwise allow it, and refuses below the
 * level with a message box. The client lights the button on its own, so a refusal has to put it out again.
 */
export const activatePrayer = (player: Player, prayer: Prayer): boolean => {
    for (const rule of prayerRules.values()) {
        const refusal = rule(player);
        if (refusal !== undefined) {
            player.sendMessage(refusal);
            showPrayer(player, prayer, false);
            return false;
        }
    }
    if (player.skills.prayer.level < 1) {
        if (player.skills.prayer.levelForExp >= prayer.level) {
            // UNVERIFIED (MR-9): Lost City 377's line, in no recording or film we have read
            player.sendMessage('You need to recharge your prayer at an altar.');
        }
        player.playSound(REFUSED_SOUND);
        showPrayer(player, prayer, false);
        return false;
    }
    if (player.skills.prayer.levelForExp < prayer.level) {
        player.playSound(REFUSED_SOUND);
        // UNVERIFIED (PY-1): the dark blue is Lost City 377's alone. A video of 2005-07 of the box would settle it
        player.sendMessage(`You need a <col=000080>Prayer level of ${prayer.level} to use ${prayer.name}.</col>`, true);
        showPrayer(player, prayer, false);
        return false;
    }

    const state = prayerStateOf(player);
    // A click is answered before the player's turn, in the tick about to be counted
    if (prayer.protects && player.tickQueue.currentTick + 1 < (state.injuredUntil ?? 0)) {
        player.sendMessage("You've been injured and can't use that prayer!");
        showPrayer(player, prayer, false);
        return false;
    }
    for (const other of activePrayers(player)) {
        if (excludes(prayer, other)) {
            deactivatePrayer(player, other);
        }
    }
    state.active.add(prayer.key);
    // A click is answered before the player's turn, so the tick it goes on in is the one about to be counted
    state.since.set(prayer.key, player.tickQueue.currentTick + 1);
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
 * more for one that boosts. `recharged` is what an altar with words of its own says.
 */
export const prayAtAltar = (
    player: Player,
    animation?: number,
    amount = player.skills.prayer.levelForExp,
    recharged = 'You recharge your prayer points.',
): void => {
    const current = player.skills.prayer.level;
    if (current >= amount) {
        // On film with the small letter, 24 August 2005 (Rif_5-90nkI, at 0:07), and in Lost City 377. The capital came with the
        // lines below getting theirs, by 17 December 2006 (HezTIk9ye1Q), after our cache
        player.sendMessage('You already have full prayer points.');
        return;
    }
    const boosting = current >= player.skills.prayer.levelForExp;
    player.sendMessage(boosting ? 'You boost your prayer points.' : recharged);
    if (animation !== undefined) {
        player.playAnimation(animation);
    }
    player.playSound(boosting ? BOOST_SOUND : RECHARGE_SOUND);
    player.skills.setLevel(Skill.PRAYER, amount);
    player.outgoingPackets.updateSkill(Skill.PRAYER, amount, player.skills.prayer.exp);
};
