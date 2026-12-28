import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { leaveByTeleport } from '@plugins/buttons/magic-teleports.plugin';
import { wildernessLevel } from '@plugins/combat/core/areas';
import { depart } from '@plugins/combat/core/departure';
import { setStat } from '@plugins/combat/core/effects';
import { freeTileAround } from '@plugins/combat/core/squares';
import { teleportBlocked } from '@plugins/combat/core/teleblock';
import { take } from '@plugins/skills/cooking/by-hand';
import { landByTeleport } from './crossing';

/**
 * A seed pod of the Grand Tree. Squash: "the roots of the Grand Tree appear, and pull you back to the main room", for five Farming
 * levels. Launch, outdoors only: "it sends a signal into the sky", and a gnome pilot comes for the player, to the glider at the
 * top of the tree, with 100 Farming experience. Neither past level 30 Wilderness (Jagex's manual of 2006, article 2745). The
 * squash is recorded as the royal seed pod's, its look and its landing (OSRS recording 2950, t5-t10); the launch's lines
 * are the RuneScape wiki's Transcript:Captain Lamdoo, his the OSRS wiki's (rev 15284215).
 */
// UNVERIFIED (MT-53): the words of a pod kept from the Wilderness, those of the amulet of glory with the same limit, and of one launched
// under a roof;
// and the launch's times, how far off the pilot lands and what he does before he is beside the player. A recording of each would settle them.
const POD = 'rs:grand_seed_pod';
const WILDERNESS_LIMIT = 30;

/** They have shut over the player on the third tick, and let them be seen again two ticks after they have come up by the king. */
const ROOTS_TAKE = { animation: 4544, graphic: 767, shutAfter: 3, arriveAt: 4 };
/** They hold on to the player for three ticks more, and are gone then, before their movement is over (OSRS, 29 times in 9 recordings). */
const ROOTS_GIVE_BACK = { animation: 4546, graphic: 769, opensAfter: 2, freeAfter: 3 };
const BY_THE_KING = new Position(2465, 3495, 0);
const FARMING_LOST = 5;

const LAUNCH = { animation: 4547, graphic: 768, bursts: 7 };
const PILOT = 'rs:captain_lamdoo';
const PILOT_AFTER = 8;
const PILOT_WAITS = 50;
const PILOT_LANDS = { from: 2, to: 5 };
const SHOUTS_EVERY = 8;
const BY_THE_GLIDER = new Position(2465, 3501, 3);
const FARMING_XP = 100;
/** The first of the caves and cellars, and the map's mark of a tile under a roof. */
const UNDERGROUND_FROM = 6400;
const UNDER_A_ROOF = 0x4;

const isOnline = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;

const keptBack = (player: Player, landing: Position): boolean => {
    if (teleportBlocked(player)) {
        return true;
    }
    if (wildernessLevel(player.position) > WILDERNESS_LIMIT) {
        player.sendMessage('A mysterious force blocks your teleport.');
        player.sendMessage("You can't use this teleport after level 30 wilderness.");
        return true;
    }
    if (!player.lock.mayStandOn(landing)) {
        player.sendMessage(player.lock.leaveRefusal);
        return true;
    }
    return false;
};

const squash = async ({ player }: ItemInteractionAction): Promise<void> => {
    if (player.delayManager.isDelayed() || keptBack(player, BY_THE_KING) || !take(player, [POD])) {
        return;
    }
    let isInside = true;
    void schedule(ROOTS_TAKE.shutAfter).then(() => isInside && player.setUnseen(true));
    try {
        await rootsPullBack(player);
    } finally {
        // However it ended: nobody is left out of the picture
        isInside = false;
        if (player.unseen) {
            player.setUnseen(false);
        }
    }
};

const rootsPullBack = async (player: Player): Promise<void> => {
    const { animation, graphic, arriveAt } = ROOTS_TAKE;
    const look = { animation, graphic: { id: graphic, height: 0 }, sound: () => undefined, arriveAt };
    if (!(await leaveByTeleport(player, look)) || !landByTeleport(player, BY_THE_KING)) {
        return;
    }
    setStat(player, 'farming', Math.max(0, player.skills.getLevel(Skill.FARMING) - FARMING_LOST));
    const { opensAfter, freeAfter } = ROOTS_GIVE_BACK;
    try {
        await player.delayManager.scriptDelay(0);
        player.playAnimation(ROOTS_GIVE_BACK.animation);
        player.playGraphics({ id: ROOTS_GIVE_BACK.graphic, delay: 0, height: 0 });
        await player.delayManager.scriptDelay(opensAfter - 1);
        player.setUnseen(false);
        await player.delayManager.scriptDelay(freeAfter - opensAfter - 1);
    } catch {
        return;
    }
    player.playAnimation(null);
};

const isOutdoors = ({ position }: Player): boolean =>
    position.y < UNDERGROUND_FROM && ((activeWorld.chunkManager.getTile(position)?.settings ?? 0) & UNDER_A_ROOF) === 0;

const isBeside = (npc: Npc, { position }: Player): boolean =>
    npc.position.level === position.level && Math.max(Math.abs(npc.position.x - position.x), Math.abs(npc.position.y - position.y)) <= 1;

/** Those who have a pilot on the way. */
const awaited = new WeakSet<Player>();

const flyOff = async (player: Player, pilot: Npc): Promise<void> => {
    if (keptBack(player, BY_THE_GLIDER)) {
        return;
    }
    const lines = [`Glider for ${player.displayName}!`, `Hello, ${player.displayName}! Let's go!`];
    pilot.face(player);
    pilot.say(lines[randomBetween(0, lines.length - 1)]);
    const arrived = depart(player);
    player.interrupt('interaction');
    player.walkingQueue.clear();
    try {
        await player.delayManager.scriptDelay(2);
    } catch {
        return;
    } finally {
        arrived();
    }
    if (landByTeleport(player, BY_THE_GLIDER)) {
        player.skills.addExp(Skill.FARMING, FARMING_XP);
    }
};

const waitsFor = async (player: Player, pilot: Npc): Promise<void> => {
    const calls = [
        `Glider here for ${player.displayName}.`,
        `Come on, ${player.displayName}!`,
        `Don't keep me waiting, ${player.displayName}!`,
        `Where's ${player.displayName}?`,
        `${player.displayName}? Where are you?`,
    ];
    for (let ticks = 1; ticks <= PILOT_WAITS; ticks++) {
        if (!isOnline(player)) {
            return;
        }
        if (wildernessLevel(player.position) > WILDERNESS_LIMIT) {
            pilot.say(`Hey! I'm not flying out this deep into the Wilderness. They don't pay me danger money, you know. I'm out of here.`);
            await schedule(3);
            return;
        }
        if (isBeside(pilot, player) && !player.delayManager.isDelayed()) {
            await flyOff(player, pilot);
            return;
        }
        if (ticks % SHOUTS_EVERY === 0) {
            pilot.say(calls[randomBetween(0, calls.length - 1)]);
        }
        pilot.walkTo(player);
        await schedule(1);
    }
    pilot.say('Oh, I give up.');
    await schedule(3);
};

const comesFor = async (player: Player): Promise<void> => {
    await schedule(LAUNCH.bursts);
    if (!isOnline(player)) {
        return;
    }
    player.sendMessage('A pilot will be with you shortly.');
    await schedule(PILOT_AFTER);
    if (!isOnline(player)) {
        return;
    }
    // The pod is spent: where there is no room to walk up from, he comes down where the player stands
    const at =
        freeTileAround(player, player.position, PILOT_LANDS.from, PILOT_LANDS.to) ??
        freeTileAround(player, player.position, 0, 1) ??
        player.position.copy();
    const pilot = await activeWorld.spawnNpc(PILOT, at, 'SOUTH', 0, player.instance, { respawn: false });
    player.sendMessage('Your glider has arrived.');
    try {
        await waitsFor(player, pilot);
    } finally {
        pilot.despawn();
    }
};

const launch = async ({ player }: ItemInteractionAction): Promise<void> => {
    if (player.delayManager.isDelayed() || awaited.has(player) || keptBack(player, BY_THE_GLIDER)) {
        return;
    }
    if (!isOutdoors(player)) {
        player.sendMessage('You can only launch the seed pod outdoors.');
        return;
    }
    if (!take(player, [POD])) {
        return;
    }
    player.interrupt('interaction');
    player.walkingQueue.clear();
    player.playAnimation(LAUNCH.animation);
    player.playGraphics({ id: LAUNCH.graphic, delay: 0, height: 0 });
    // One line in the recordings: more than the chatbox of 2006 is wide
    player.sendMessage(['The seed pod is released high into the air and the pod bursts in a pyrotechnic', 'like display.']);
    awaited.add(player);
    try {
        await comesFor(player);
    } finally {
        awaited.delete(player);
    }
};

export default {
    pluginId: 'rs:grand_seed_pod',
    hooks: [
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: POD, options: 'squash', handler: squash },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: POD, options: 'launch', handler: launch },
    ],
} as ContentPlugin;
