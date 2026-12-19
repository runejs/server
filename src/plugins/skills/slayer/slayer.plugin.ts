import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { isPlayer } from '@engine/world/actor/util';
import { maxHitpointsOf } from '@plugins/combat/core/combat-state';
import {
    type PlayerSlayerTask,
    SLAYER_KEY,
    currentTask,
    eligibleFor,
    masterByNpc,
    masterRefusal,
    pickAssignment,
    slayerMaster,
    slayerMasterIds,
    slayerNpcKeys,
    slayerTask,
    slayerTaskOf,
} from './slayer';

const ENCHANTED_GEM = 'rs:enchanted_gem';

const hasGem = (player: Player): boolean => player.inventory.has(gameId(ENCHANTED_GEM)) || player.bank.has(gameId(ENCHANTED_GEM));

/** What the player is hunting and how many are left, as the gem and the masters say it. */
const progressLine = (task: PlayerSlayerTask): string =>
    `You're assigned to kill ${slayerTask(task.task)?.name ?? task.task}; only ${task.remaining} more to go.`;

/**
 * A master's word on an assignment: refused below their combat level, told about a task still running, or given a
 * new one by weight from those the player meets the needs of, with an enchanted gem if they have none.
 */
const assign = async (player: Player, npc: Npc, masterId: string): Promise<void> => {
    const master = slayerMaster(masterId)!;
    const speak = (line: string, emote = Emote.GENERIC) => dialogue([player, { npc, key: 'master' }], [master => [emote, line]]);

    const refusal = masterRefusal(master, player.skills.getCombatLevel(), player.skills.getLevel(Skill.SLAYER));
    if (refusal) {
        await speak(refusal);
        return;
    }
    const running = currentTask(player);
    if (running) {
        await speak(
            `You're still hunting ${slayerTask(running.task)?.name}; you have ${running.remaining} to go. Come back when you've finished your task.`,
        );
        return;
    }
    const picked = pickAssignment(eligibleFor(player, master), randomBetween);
    if (!picked) {
        await speak("I haven't got anything you can hunt yet. Come back when you're stronger.");
        return;
    }
    const task: PlayerSlayerTask = { task: picked.task, remaining: picked.amount, master: masterId };
    player.savedMetadata[SLAYER_KEY] = task;
    const name = slayerTask(picked.task)!.name;
    await speak(`Excellent, you're doing great. Your new task is to kill ${picked.amount} ${name}.`, Emote.HAPPY);
    if (!hasGem(player) && player.inventory.hasSpace()) {
        player.giveItem(gameId(ENCHANTED_GEM));
        await speak("You'll also need this enchanted gem: it lets Slayer Masters like myself tell you how your task is going.");
    }
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const masterId = masterByNpc(npc.key);
    if (!masterId) {
        return;
    }
    let wantsTask = false;
    await dialogue(
        [player, { npc, key: 'master' }],
        [
            master => [Emote.GENERIC, "'Ello, and what are you after, then?"],
            options => [
                'I need another assignment.',
                [player => [Emote.GENERIC, 'I need another assignment.'], execute(() => (wantsTask = true))],
                'Er... nothing...',
                [player => [Emote.GENERIC, 'Er... nothing...']],
            ],
        ],
    );
    if (wantsTask) {
        await assign(player, npc, masterId);
    }
};

/** A kill of something the task counts: one fewer to go, Slayer experience of its hitpoints, the last says so. */
const kill: npcDeathActionHandler = ({ npc, killer }) => {
    if (!killer || !isPlayer(killer)) {
        return;
    }
    const task = currentTask(killer);
    if (!task || slayerTaskOf(npc.key) !== task.task) {
        return;
    }
    task.remaining -= 1;
    killer.skills.addExp(Skill.SLAYER, maxHitpointsOf(npc));
    if (task.remaining === 0) {
        killer.sendMessage("You've completed your task; return to a Slayer master.");
    }
};

/** The enchanted gem: what the player is hunting and how many are left. */
const activateGem: itemInteractionActionHandler = ({ player }) => {
    const task = currentTask(player);
    player.sendMessage(task ? progressLine(task) : 'You need something new to hunt.');
};

export default {
    pluginId: 'rs:slayer_masters',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: slayerMasterIds().map(id => slayerMaster(id)!.npc),
            options: 'talk-to',
            walkTo: true,
            handler: talk,
        },
        { type: 'npc_death', npcs: slayerNpcKeys(), handler: kill },
        { type: 'item_interaction', itemIds: ENCHANTED_GEM, options: 'activate', handler: activateGem },
    ],
};
