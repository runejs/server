import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { schedule } from '@engine/world/task';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import type { LandscapeObject } from '@runejs/filestore';
import { type Loot, rollOne, thievingLevel } from './thieving';

/**
 * The Rogues' Den under the Toad and Chicken in Burthorpe: the way in and out, and the four wall safes of its lobby. The maze
 * is minigames/rogues-maze.
 *
 * The trapdoor is recorded: a tick after the player gets there (OSRS cap3247 t1300, cap3131 t17378). A safe is worked at by itself, a try every four ticks, until it opens or springs a
 * trap: the OSRS wiki's Wall safe (lobby), whose odds are Jagex's and whose share of traps was measured over 4,780 tries.
 *
 * UNVERIFIED (MF-40): the safe's lines are 2009scape's; which of the cache's animations and sounds goes where, and how long the
 * spikes and the open safe show, are read from their names and the wiki's times. A recording of a safe would settle them.
 */
const TRAPDOOR = 'rs:object/7257';
const PASSAGE = 'rs:object/7258';
const SAFE = 'rs:object/7236';
const OPEN_SAFE = 7238;
const FLOOR_SPIKES = 7227;

const DEN = new Position(3061, 4985, 1);
const INN = new Position(2906, 3537, 0);

const LEVEL = 50;
const XP = 70;
const CHANCE: [number, number] = [8, 160];
const CHANCE_WITH_STETHOSCOPE: [number, number] = [16, 192];
const FIRST_TRY_TICKS = 3;
const TRY_TICKS = 4;
/** One failed try in this many springs the trap. */
const TRAP_ONE_IN = 2;
const TRAP_DAMAGE: [number, number] = [2, 6];
const SPIKES_TICKS = 2;
const OPEN_TICKS = 5;

const LOOT_TOTAL = 128;
const loot = (item: string, amount: number, weight: number): Loot => ({ item, min: amount, max: amount, weight });
const LOOT: Loot[] = [
    loot('rs:coins', 10, 25),
    loot('rs:coins', 20, 56),
    loot('rs:coins', 40, 21),
    loot('rs:uncut_sapphire', 1, 12),
    loot('rs:uncut_emerald', 1, 9),
    loot('rs:uncut_ruby', 1, 4),
    loot('rs:uncut_diamond', 1, 1),
];

const Seq = { CRACK_START: 2247, CRACK_ON: 2248, CRACK_OPEN: 2249, SPIKED: 1113, SPIKES_RISE: 1111 };
const Sound = { CRACK: 'rs:sound/safe_crack', OPEN: 'rs:sound/rogue_safe_open', SPIKES: 1383 };
/** The shape of a loc that lies on the ground. */
const GROUND_DECORATION = 22;

const enterDen = ({ player }: ObjectInteractionAction): void => {
    player.teleport(DEN);
};

const leaveDen = async ({ player }: ObjectInteractionAction): Promise<void> => {
    // UNVERIFIED (MF-41): Lost City 377's line; its trapdoor's is not in the recording of it. A recording would settle it.
    player.sendMessage('You walk through the passage...');
    await player.delayManager.scriptDelay(0);
    player.teleport(INN);
};

const safeOpens = (player: Player): boolean => {
    const [low, high] = player.hasItemInInventory('rs:stethoscope') ? CHANCE_WITH_STETHOSCOPE : CHANCE;
    return statRandom(thievingLevel(player), low, high);
};

const springTrap = async (player: Player): Promise<void> => {
    const { instance } = player;
    const { x, y, level } = player.position;
    const spikes = { objectId: FLOOR_SPIKES, x, y, level, type: GROUND_DECORATION, orientation: 0 } as LandscapeObject;
    player.sendMessage('You slip and trigger a trap!');
    player.playAnimation(Seq.SPIKED);
    player.playSound(Sound.SPIKES);
    dealDamage(player, { damage: randomBetween(...TRAP_DAMAGE) });
    instance.spawnGameObject(spikes);
    instance.animateGameObject(spikes, Seq.SPIKES_RISE);
    await schedule(SPIKES_TICKS);
    instance.despawnGameObject(spikes);
    // It goes round until it is ended: a trap with the same movement ends it as it stops (OSRS recording 1698, t1557 to 1563)
    player.stopAnimation();
};

const takeLoot = (player: Player, safe: LandscapeObject): void => {
    player.playAnimation(Seq.CRACK_OPEN);
    player.playSound(Sound.OPEN);
    player.sendMessage('You get some loot.');
    const found = rollOne(LOOT, LOOT_TOTAL);
    if (found) {
        giveOrDrop(player, { itemId: gameId(found.item), amount: found.min });
    }
    player.skills.addExp('thieving', XP);
    void player.instance.replaceGameObject(OPEN_SAFE, safe, OPEN_TICKS);
};

const crackSafe = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (thievingLevel(player) < LEVEL) {
        player.sendMessage(`You need to be level ${LEVEL} thief to crack this safe.`);
        return;
    }
    if (player.inventory.isFull()) {
        player.sendMessage('Not enough inventory space.');
        return;
    }
    player.sendMessage('You start cracking the safe.');
    player.playAnimation(Seq.CRACK_START);
    player.playSound(Sound.CRACK);
    try {
        await player.tickQueue.requestTicks({ ticks: FIRST_TRY_TICKS, type: QueueType.WEAK });
        while (!safeOpens(player)) {
            if (randomBetween(1, TRAP_ONE_IN) === 1) {
                await springTrap(player);
                return;
            }
            player.playAnimation(Seq.CRACK_ON);
            player.playSound(Sound.CRACK);
            await player.tickQueue.requestTicks({ ticks: TRY_TICKS, type: QueueType.WEAK });
        }
    } catch {
        // Left off: walked away, or clicked elsewhere
        return;
    }
    takeLoot(player, object);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:thieving_rogues_den',
    hooks: [
        { type: 'object_interaction', objectIds: TRAPDOOR, options: 'enter', walkTo: true, handler: enterDen },
        { type: 'object_interaction', objectIds: PASSAGE, options: 'enter', walkTo: true, handler: leaveDen },
        { type: 'object_interaction', objectIds: SAFE, options: 'crack', walkTo: true, handler: crackSafe },
    ],
};

export default plugin;
