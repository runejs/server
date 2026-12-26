import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { timerTicks } from '@engine/world/actor/player/timer';
import { Skill, type SkillName } from '@engine/world/actor/skills';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { isPraying } from '../prayer/prayers';
import { hitpointsOf, isDying, maxHitpointsOf, setHitpoints } from './combat-state';
import { baseLevelOf } from './effects';
import { npcDetailsOf } from './npc-details';

/**
 * The stats a curse can lower on an NPC, which come back with its hitpoints.
 */
const NPC_COMBAT_SKILLS: readonly SkillName[] = ['attack', 'strength', 'defence', 'magic', 'ranged'];

/**
 * One hitpoint comes back every minute, and every other stat moves one point towards its level in the same
 * time: up when it has been drained, down when it has been boosted.
 */
export const HITPOINTS_REGENERATION_TICKS = 100;
export const STAT_REGENERATION_TICKS = 100;
export const STAT_BOOST_DECAY_TICKS = 100;

/**
 * The runs of an actor's regeneration timers. A timer is restarted by giving it a new run number: the old run
 * ends quietly when it next wakes. Owned by the combat plugins; the engine only names the shape.
 */
export interface RegenerationState {
    hitpointsRun: number;
    statsRun: number;
    boostsRun: number;
}

let runs = 0;

const stateOf = (actor: Actor): RegenerationState => {
    if (!actor.metadata.regeneration) {
        actor.metadata.regeneration = { hitpointsRun: 0, statsRun: 0, boostsRun: 0 };
    }
    return actor.metadata.regeneration;
};

/**
 * Waits the ticks: a player's go on whatever they are at (player/timer.ts), an NPC's wait behind a delay. Never once the
 * actor has left the world: resolves false when the wait ended for good.
 */
const wait = async (actor: Actor, ticks: number, pausable?: () => boolean): Promise<boolean> => {
    try {
        await (isPlayer(actor) ? timerTicks(actor, ticks, 'goes on') : actor.tickQueue.requestTicks({ ticks, pausable }));
        return true;
    } catch {
        return false;
    }
};

/**
 * The ticks to an actor's next hitpoint: Rapid Heal doubles a player's rate, and a few NPCs heal at one of their own.
 */
const ticksToHeal = (actor: Actor): number => {
    if (isPlayer(actor)) {
        return isPraying(actor, 'rapid_heal') ? HITPOINTS_REGENERATION_TICKS / 2 : HITPOINTS_REGENERATION_TICKS;
    }
    return (isNpc(actor) && npcDetailsOf(actor)?.combat?.regenerationTicks) || HITPOINTS_REGENERATION_TICKS;
};

const regenerateHitpoints = async (actor: Actor, run: number): Promise<void> => {
    const state = stateOf(actor);
    let sinceStats = 0;
    while (state.hitpointsRun === run) {
        const ticks = ticksToHeal(actor);
        // An NPC with nothing to restore may let the timer wait with its turn while nobody is near (Npc.mayPause);
        // a hurt or drained one keeps healing, watched or not
        if (!(await wait(actor, ticks, isNpc(actor) ? npcWholeCheck(actor) : undefined))) {
            return;
        }
        // The dying get none back, though the timer goes on: at 39 of 41 deaths recorded in OSRS they stay at 0, two of them with a point due
        if (state.hitpointsRun !== run || isDying(actor)) {
            continue;
        }
        const hitpoints = hitpointsOf(actor);
        // At nothing they have just been killed, in this very tick, and the death has not begun yet: a point back would call it off
        if (hitpoints > 0 && hitpoints < maxHitpointsOf(actor)) {
            setHitpoints(actor, hitpoints + 1);
        }
        // An NPC's stats keep the common pace, however fast it heals
        sinceStats += ticks;
        if (isNpc(actor) && sinceStats >= STAT_REGENERATION_TICKS) {
            sinceStats = 0;
            restoreNpcStats(actor);
        }
    }
};

/**
 * Whether an NPC has its hitpoints and every combat stat at their levels, nothing for regeneration to restore: a
 * check asked every tick while the NPC waits unwatched, so its levels are looked up once, when the wait starts.
 */
const npcWholeCheck = (npc: Npc): (() => boolean) => {
    const hitpoints = Skill.HITPOINTS;
    const max = maxHitpointsOf(npc);
    const bases = NPC_COMBAT_SKILLS.map(skill => [Skill[skill.toUpperCase() as keyof typeof Skill], baseLevelOf(npc, skill)] as const);
    return () => npc.skills.get(hitpoints).level >= max && bases.every(([skill, base]) => npc.skills.get(skill).level >= base);
};

/**
 * An NPC's lowered stats come back a point a minute on the same timer, as the game's NPC regeneration does.
 */
const restoreNpcStats = (npc: Npc): void => {
    for (const skill of NPC_COMBAT_SKILLS) {
        const level = npc.skills.get(skill).level;
        if (level < baseLevelOf(npc, skill)) {
            npc.skills.setLevel(skill, level + 1);
        }
    }
};

/**
 * Every skill but hitpoints and prayer, which have timers of their own.
 */
const restoringSkills = (player: Player): number[] =>
    player.skills.values.map((_, skill) => skill).filter(skill => skill !== Skill.HITPOINTS && skill !== Skill.PRAYER);

/** A place's own say over whether a player's skills come back to their levels there (the Rogues' Den's maze, where none does). */
export type RestoringRule = (player: Player) => boolean;

const restoringRules = new Map<string, RestoringRule>();

/** Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const setRestoringRule = (name: string, rule: RestoringRule): void => {
    restoringRules.set(name, rule);
};

const nudgeSkill = (player: Player, skill: number, towards: 'up' | 'down'): void => {
    if ([...restoringRules.values()].some(rule => !rule(player))) {
        return;
    }
    const { level, exp } = player.skills.get(skill);
    const base = player.skills.getLevelForExp(exp);
    if ((towards === 'up' && level < base) || (towards === 'down' && level > base)) {
        const changed = towards === 'up' ? level + 1 : level - 1;
        player.skills.setLevel(skill, changed);
        player.outgoingPackets.updateSkill(skill, changed, exp);
    }
};

const regenerateStats = async (player: Player, run: number): Promise<void> => {
    const state = stateOf(player);
    while (state.statsRun === run) {
        // Rapid Restore doubles the rate
        const ticks = isPraying(player, 'rapid_restore') ? STAT_REGENERATION_TICKS / 2 : STAT_REGENERATION_TICKS;
        if (!(await wait(player, ticks))) {
            return;
        }
        if (state.statsRun !== run) {
            continue;
        }
        for (const skill of restoringSkills(player)) {
            nudgeSkill(player, skill, 'up');
        }
    }
};

const decayBoosts = async (player: Player, run: number): Promise<void> => {
    const state = stateOf(player);
    while (state.boostsRun === run) {
        if (!(await wait(player, STAT_BOOST_DECAY_TICKS))) {
            return;
        }
        if (state.boostsRun !== run) {
            continue;
        }
        for (const skill of restoringSkills(player)) {
            nudgeSkill(player, skill, 'down');
        }
    }
};

/**
 * Starts the hitpoints timer fresh. Toggling Rapid Heal does this, so the new rate counts from now.
 */
export const restartHitpointsRegeneration = (actor: Actor): void => {
    const state = stateOf(actor);
    state.hitpointsRun = ++runs;
    regenerateHitpoints(actor, state.hitpointsRun);
};

/**
 * Starts the stat timer fresh. Toggling Rapid Restore does this.
 */
export const restartStatRegeneration = (player: Player): void => {
    const state = stateOf(player);
    state.statsRun = ++runs;
    regenerateStats(player, state.statsRun);
};

const startBoostDecay = (player: Player): void => {
    const state = stateOf(player);
    state.boostsRun = ++runs;
    decayBoosts(player, state.boostsRun);
};

/**
 * Starts every regeneration timer an actor has, for as long as they are in the world. NPCs only heal.
 */
export const startRegeneration = (actor: Actor): void => {
    restartHitpointsRegeneration(actor);
    if (isPlayer(actor)) {
        restartStatRegeneration(actor);
        startBoostDecay(actor);
    }
};
