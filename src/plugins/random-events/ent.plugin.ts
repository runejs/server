import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findNpc } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { bestAxe } from '@plugins/skills/woodcutting/axes';
import { CHOP_CYCLE_TICKS, WOODCUTTING_SOUNDS, treeFor } from '@plugins/skills/woodcutting/woodcutting.constants';
import { readyToSwing } from '@plugins/skills/woodcutting/woodcutting.plugin';
import { addRandomEvent, eventOver } from './core/events';
import { AXE_TOOLS, changeTool, toolOf } from './core/tools';
import { visitorTicks, whileThere } from './core/visitors';

/**
 * The Ent: "Some trees like to fight back, if a tree turns out to be an Ent then leave it well alone or your axe may get broken"
 * (Jagex's article, 2 November 2006). The tree the player cuts is one, for a minute: it looks the same but for its moving. Bob mends
 * the axe (npcs/shops/mending.plugin.ts).
 *
 * The minute is on film, by Lost City 377's note (eGLAXnneCsg, 22 August 2006); so are the lines (1vo3B5DEgIQ). Which tree has which
 * Ent, and that the player cuts on by themselves, are Lost City's (macro_event_ent.rs2).
 *
 * UNVERIFIED (MR-46): that the axe breaks at the seventh roll, how the Ent moves as it does (335) and what is heard, all of which
 * Lost City is unsure of. A film of an axe being broken would settle them.
 */
const ENTS = new Map<number, number>([
    // Trees and dead trees
    [1276, 1719],
    [1278, 1721],
    [1330, 1744],
    [3879, 1747],
    [3883, 1748],
    [1315, 1741],
    [1316, 1742],
    [1282, 1722],
    [1285, 1723],
    [1286, 1724],
    [1365, 1725],
    [1289, 1727],
    [1290, 1728],
    [1291, 1729],
    [1383, 1731],
    [1384, 1745],
    // Achey, oak, willows, teak, maple, hollow trees, mahogany, yew, magic
    [2023, 1746],
    [1281, 1739],
    [1308, 1736],
    [5551, 1737],
    [5553, 1738],
    [9036, 2535],
    [1307, 1735],
    [2289, 1749],
    [4060, 1750],
    [9034, 2534],
    [1309, 1740],
    [1306, 1734],
]);
const STANDS_TICKS = 60;
const ROLLS_UNTIL_IT_BREAKS = 7;
const STRIKES = 335;
const STRIKE_SOUND = 'rs:sound/staff_stab';
const WAKES_SOUND = 'rs:sound/anothercry';

const treeOf = new Map([...ENTS].map(([tree, ent]) => [ent, treeFor(tree)!]));

/** How often each player has struck at an Ent since one last broke their axe (Lost City's %macro_ent_counter). */
const struck = new WeakMap<Player, number>();

const breaksTheAxe = (player: Player, ent: Npc): void => {
    const tool = toolOf(AXE_TOOLS, bestAxe(player)?.itemId);
    if (tool) {
        changeTool(player, tool.whole, tool.broken);
    }
    player.sendMessage("That's not a tree, it's an Ent!");
    player.sendMessage('The Ent damages your axe!');
    ent.playAnimation(STRIKES);
    ent.face(player.position.copy());
    player.stopAnimation();
    player.playSound(STRIKE_SOUND);
};

/** Cut as a tree is, at the same pace, but nothing comes of it. */
const cut = async (player: Player, ent: Npc): Promise<void> => {
    const tree = treeOf.get(ent.id);
    if (!tree || !readyToSwing(player, tree)) {
        return;
    }
    const swings = (): boolean => {
        const axe = ent.exists ? readyToSwing(player, tree) : null;
        if (!axe) {
            player.stopAnimation();
            return false;
        }
        player.playAnimation(axe.animationId);
        player.playSound(WOODCUTTING_SOUNDS.CHOP);
        return true;
    };
    try {
        await player.tickQueue.requestTicks({ ticks: 1, type: QueueType.WEAK });
        if (!swings()) {
            return;
        }
        player.sendMessage('You swing your axe at the tree.');
        for (let wait = CHOP_CYCLE_TICKS - 2; ; wait = CHOP_CYCLE_TICKS) {
            await player.tickQueue.requestTicks({ ticks: wait, type: QueueType.WEAK });
            if (!swings()) {
                return;
            }
            const strikes = (struck.get(player) ?? 0) + 1;
            if (strikes === ROLLS_UNTIL_IT_BREAKS) {
                struck.delete(player);
                breaksTheAxe(player, ent);
                return;
            }
            struck.set(player, strikes);
        }
    } catch {
        // They did something else
        player.stopAnimation();
    }
};

const wakes = async (player: Player, key: string, at: Position): Promise<void> => {
    const ent = await activeWorld.spawnNpc(key, at, 'SOUTH', 0, player.instance, { respawn: false });
    void cut(player, ent);
    await visitorTicks(ent, STANDS_TICKS);
    ent.despawn();
};

addRandomEvent({
    key: 'ent',
    comesOf: ({ work, object }) => work === 'woodcutting' && ENTS.has(object?.objectId ?? -1),
    begin: (player, turn) => {
        const tree = turn?.object;
        const ent = tree && ENTS.get(tree.objectId);
        const key = ent === undefined ? undefined : findNpc(ent)?.key;
        if (!tree || !key) {
            return false;
        }
        // The two change places on one tick, and an Ent stands in the way as its tree did (its block_walk)
        void player.instance.hideGameObjectTemporarily(tree, STANDS_TICKS);
        player.playSound(WAKES_SOUND);
        eventOver(player);
        whileThere(wakes(player, key, new Position(tree.x, tree.y, tree.level)));
        return true;
    },
});

const chop: npcInteractionActionHandler = ({ player, npc }) => {
    player.face(npc, false, false);
    return cut(player, npc);
};

export default {
    pluginId: 'rs:random_event_ent',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: [...ENTS.values()].map(ent => findNpc(ent).key!),
            options: 'chop down',
            walkTo: true,
            handler: chop,
        },
    ],
} satisfies ContentPlugin;
