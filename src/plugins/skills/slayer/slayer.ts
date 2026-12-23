import { npcSpawns } from '@engine/config/config-handler';
import { questMap } from '@engine/plugins/loader';
import type { Player } from '@engine/world/actor/player/player';
import { slayerLevelOf } from '@plugins/combat/slayer.plugin';
import * as data from '../../../../data/config/slayer-tasks.json';

export interface SlayerTask {
    /** As a master says it mid-sentence: "goblins". */
    name: string;
    /** What a master says when asked for a tip on it. */
    tip: string;
    npcs: string[];
    combatLevel?: number;
    quest?: string;
    /** Its monsters stand nowhere until something brings them out: a mogre fished up, a shade out of its shadow. */
    appears?: boolean;
}

export interface Assignment {
    task: string;
    amount: [number, number];
    weight: number;
}

export interface SlayerMaster {
    npc: string;
    /** Where the master is, as the others say it: "in Burthorpe". */
    where: string;
    combatLevel?: number;
    slayerLevel?: number;
    assigns: Assignment[];
}

/** What a player is hunting, or last hunted (none remaining): kept in their save. */
export interface PlayerSlayerTask {
    task: string;
    remaining: number;
    master: string;
}

export const SLAYER_KEY = 'slayerTask';

const tasks = data.tasks as Record<string, SlayerTask>;
const masters = data.masters as unknown as Record<string, SlayerMaster>;

export const slayerTask = (id: string): SlayerTask | undefined => tasks[id];
export const slayerMasterIds = (): string[] => Object.keys(masters);
export const slayerMaster = (id: string): SlayerMaster | undefined => masters[id];
export const masterByNpc = (npcKey: string): string | undefined => Object.keys(masters).find(id => masters[id].npc === npcKey);
/** Every NPC some task counts. */
export const slayerNpcKeys = (): string[] => [...new Set(Object.values(tasks).flatMap(task => task.npcs))];

/** Whether a kill of this NPC counts for the task: one may count for two, as a death wing does for bats and for ghosts. */
export const countsFor = (taskId: string, npcKey: string): boolean => tasks[taskId]?.npcs.includes(npcKey) ?? false;

/** A task as a master gives a new one: "Cave Slimes" (recorded, OSRS 1445). Elsewhere its name is small: "hunting fire giants" (1104). */
export const taskTitle = (task: SlayerTask): string => task.name.replace(/\b[a-z]/g, letter => letter.toUpperCase());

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

/** The NPCs the world's spawns place, listed again only when the spawns are loaded anew. */
let listed: { spawns: typeof npcSpawns; keys: ReadonlySet<string> } | null = null;
const standingNpcs = (): ReadonlySet<string> => {
    if (listed?.spawns !== npcSpawns) {
        listed = { spawns: npcSpawns, keys: new Set(npcSpawns.map(({ npcKey }) => npcKey)) };
    }
    return listed.keys;
};

/** Whether a task can be done at all: one of its monsters stands somewhere in the world, or is brought out. */
export const canBeHunted = (task: SlayerTask, standing = standingNpcs()): boolean =>
    task.appears === true || task.npcs.some(npc => standing.has(npc));

/** Whether a master takes a player of these levels on. */
export const masterTakes = (master: SlayerMaster, combatLevel: number, slayerLevel: number): boolean =>
    combatLevel >= (master.combatLevel ?? 0) && slayerLevel >= (master.slayerLevel ?? 1);

/**
 * The master best able to train a player: the highest who takes them on. The one the others name, and the one the
 * enchanted gem reaches (tip.it, October 2006: "You will talk to the master most appropriate for you").
 */
export const bestMaster = (combatLevel: number, slayerLevel: number): string =>
    slayerMasterIds()
        .reverse()
        .find(id => masterTakes(masters[id], combatLevel, slayerLevel))!;

/** The assignments a master may give this player: those that can be done, and whose Slayer, combat and quest needs they meet. */
export const eligibleAssignments = (
    master: SlayerMaster,
    {
        combatLevel,
        slayerLevel,
        questDone: done,
        huntable = task => canBeHunted(task),
    }: { combatLevel: number; slayerLevel: number; questDone: (quest?: string) => boolean; huntable?: (task: SlayerTask) => boolean },
): Assignment[] =>
    master.assigns.filter(assignment => {
        const task = tasks[assignment.task];
        return (
            !!task && huntable(task) && slayerLevel >= taskSlayerLevel(task) && combatLevel >= (task.combatLevel ?? 1) && done(task.quest)
        );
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
        // UNVERIFIED (SL-7): the level without a boost, as OSRS has it. A 2006 source on boosting for a task would settle it
        slayerLevel: player.skills.getLevel('slayer', true),
        questDone: quest => questDone(player, quest),
    });

/** Whether Turael would replace this task: only one he never sets himself (Jagex's Slayer FAQ, 2007). */
export const turaelReplaces = (taskId: string): boolean => !masters.turael.assigns.some(assignment => assignment.task === taskId);

/** The task a player is on. One given before its monsters were found to stand nowhere is none: they may have another. */
export const currentTask = (player: Player): PlayerSlayerTask | null => {
    const task = player.savedMetadata[SLAYER_KEY] as PlayerSlayerTask | undefined;
    return task && task.remaining > 0 && tasks[task.task] && canBeHunted(tasks[task.task]) ? task : null;
};
