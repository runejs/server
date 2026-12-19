import { questMap } from '@engine/plugins/loader';
import type { Player } from '@engine/world/actor/player/player';
import { slayerLevelOf } from '@plugins/combat/slayer.plugin';
import * as data from '../../../../data/config/slayer-tasks.json';

export interface SlayerTask {
    name: string;
    /** What a master says when asked for a tip on it. */
    tip?: string[];
    npcs: string[];
    combatLevel?: number;
    quest?: string;
}

export interface Assignment {
    task: string;
    amount: [number, number];
    weight: number;
}

export interface SlayerMaster {
    npc: string;
    where: string;
    combatLevel?: number;
    slayerLevel?: number;
    quest?: string;
    assigns: Assignment[];
}

/** What a player is hunting: kept in their save. */
export interface PlayerSlayerTask {
    task: string;
    remaining: number;
    master: string;
    /** Turael has given this task in place of another's: he does that once a task. */
    swapped?: boolean;
}

export const SLAYER_KEY = 'slayerTask';

const tasks = data.tasks as Record<string, SlayerTask>;
const masters = data.masters as unknown as Record<string, SlayerMaster>;
const taskByNpc = new Map<string, string>(
    Object.entries(tasks).flatMap(([id, task]) => task.npcs.map(npc => [npc, id] as [string, string])),
);

export const slayerTask = (id: string): SlayerTask | undefined => tasks[id];
export const slayerMasterIds = (): string[] => Object.keys(masters);
export const slayerMaster = (id: string): SlayerMaster | undefined => masters[id];
export const masterByNpc = (npcKey: string): string | undefined => Object.keys(masters).find(id => masters[id].npc === npcKey);
/** Every NPC some task counts. */
export const slayerNpcKeys = (): string[] => [...taskByNpc.keys()];

/** The task an NPC counts for, if any. */
export const slayerTaskOf = (npcKey: string): string | undefined => taskByNpc.get(npcKey);

/** The Slayer level a task needs: the highest its monsters ask (rune-js-combat's levels), 1 where none does. */
export const taskSlayerLevel = (task: SlayerTask): number => Math.max(1, ...task.npcs.map(npc => slayerLevelOf(npc) ?? 1));

/**
 * Whether a quest a task or master names is done: a quest the server does not have yet counts as done, as
 * `hasQuestRequirement` has it, so a task is not held back by a quest nobody can play.
 */
const questDone = (player: Player, name: string | undefined): boolean => {
    if (!name) {
        return true;
    }
    const quest = Object.values(questMap).find(each => each.name.toLowerCase() === name.replace(/ \(.*\)$/, '').toLowerCase());
    return quest ? player.hasQuestRequirement(quest.id) : true;
};

/** Why a master gives this player no task (too weak), or null. */
export const masterRefusal = (master: SlayerMaster, combatLevel: number, slayerLevel: number): string | null => {
    if (combatLevel < (master.combatLevel ?? 0)) {
        return `You need a combat level of at least ${master.combatLevel} to receive tasks from me.`;
    }
    if (slayerLevel < (master.slayerLevel ?? 1)) {
        return `You need a Slayer level of at least ${master.slayerLevel} to receive tasks from me.`;
    }
    return null;
};

/** The assignments a master may give this player: those whose Slayer, combat and quest needs they meet. */
export const eligibleAssignments = (
    master: SlayerMaster,
    { combatLevel, slayerLevel, questDone: done }: { combatLevel: number; slayerLevel: number; questDone: (quest?: string) => boolean },
): Assignment[] =>
    master.assigns.filter(assignment => {
        const task = tasks[assignment.task];
        return !!task && slayerLevel >= taskSlayerLevel(task) && combatLevel >= (task.combatLevel ?? 1) && done(task.quest);
    });

/** One assignment by weight, and an amount in its range; `roll(lo, hi)` gives a whole number between, inclusive. */
export const pickAssignment = (
    choices: Assignment[],
    roll: (low: number, high: number) => number,
): { task: string; amount: number } | null => {
    const total = choices.reduce((sum, choice) => sum + choice.weight, 0);
    if (total === 0) {
        return null;
    }
    let left = roll(1, total);
    for (const choice of choices) {
        left -= choice.weight;
        if (left <= 0) {
            return { task: choice.task, amount: roll(choice.amount[0], choice.amount[1]) };
        }
    }
    return null;
};

export const eligibleFor = (player: Player, master: SlayerMaster): Assignment[] =>
    eligibleAssignments(master, {
        combatLevel: player.skills.getCombatLevel(),
        slayerLevel: player.skills.getLevel('slayer'),
        questDone: quest => questDone(player, quest),
    });

/**
 * Whether Turael would give a player an easier task in place of this one: another master's, one he never sets himself,
 * and not one he has already swapped (Jagex's Slayer FAQ, 2007: "He'll only do this if your task is something he'd
 * never set himself"; once a task, as OSRS has it).
 */
export const turaelSwaps = (task: PlayerSlayerTask): boolean =>
    task.master !== 'turael' && !task.swapped && !masters.turael.assigns.some(assignment => assignment.task === task.task);

export const currentTask = (player: Player): PlayerSlayerTask | null => {
    const task = player.savedMetadata[SLAYER_KEY] as PlayerSlayerTask | undefined;
    return task && task.remaining > 0 ? task : null;
};
