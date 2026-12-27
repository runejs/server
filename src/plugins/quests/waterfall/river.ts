import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { dealDamage } from '@plugins/combat/core/hits';
import { waitsThere } from '@plugins/quests/waits-there';
import { onObstacle, walkOver } from '@plugins/skills/agility/obstacles';
import type { LandscapeObject } from '@runejs/filestore';
import { hudonSpeaksFirst } from './hudon';
import { AMULET, Stage, carries, reach, stageOf } from './stages';

/**
 * Down the river to the ledge behind the falls: raft, rock, tree, barrel and door. quest_waterfall.rs2; the lines and their seconds are on the
 * film of 18 March 2007 (D80JSlBEC6I, 0:44 to 1:40), the rope's ticks in OSRS recording 1533 (t3162 to 3170).
 */
const at = (x: number, y: number): Position => new Position(x, y, 0);

/** Where the river leaves whoever it has had. */
export const WASHED_UP = at(2527, 3413);
const RAFT_LANDS = at(2512, 3481);
export const LEDGE = at(2511, 3463);
const BEHIND_THE_FALLS = at(2575, 9861);
const FALL_HURTS = 8;

// UNVERIFIED (CQ-106): that it is heard at the tree and the ledge. Lost City has it from Old School
const SPLASH_SOUND = 'rs:sound/watersplash';
const SPLASH = 68;

/** For a part of the way that nobody can stay in: whoever leaves the world there is found on the bank. */
export const onTheBankIfTheyLeave = async (player: Player, way: () => Promise<void>): Promise<void> => {
    const stopListening = player.onLogout(() => player.teleport(WASHED_UP.copy()));
    try {
        await way();
    } finally {
        stopListening();
    }
};

export const boardRaft: objectInteractionActionHandler = async ({ player }) => {
    if (stageOf(player) === Stage.notStarted) {
        await dialogue([player], [text => `You're not sure if the raft is safe to use.\nBest to leave it alone.`]);
        return;
    }
    player.sendMessage('You board the small raft');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    player.sendMessage('and you push off down stream.');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    player.teleport(RAFT_LANDS.copy());
    player.sendMessage('The raft is pulled down stream by strong currents.');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    player.sendMessage('You crash into a small land mound');
    if (!(await waitsThere(player, 2)) || stageOf(player) !== Stage.started) {
        return;
    }
    const hudon = activeWorld.npcList.find(npc => npc?.exists && npc.key === 'rs:hudon');
    if (hudon) {
        await hudonSpeaksFirst(player, hudon);
    }
};

/** From where the rock can be swum to, or roped. */
const MOUND = { x: 2510, y: 3476, w: 5, h: 6, level: 0 };
/** human_swim_ready and human_swim; human_drowning; human_wading_ready and human_wading. */
const SWIMS = scriptedStance(773, 772);
const DROWNS = scriptedStance(773, 765);
const WADES = scriptedStance(777, 776);

// UNVERIFIED (CQ-106): the swim, its lines too, has no source but Lost City, which names a film for it (fMODzckAC48, 2:27, not on this disk)
export const swimToRock: objectInteractionActionHandler = async ({ player, object }) => {
    if (player.position.y <= object.y) {
        player.sendMessage("You don't see that being any help.");
        return;
    }
    if (!areaContains(MOUND, player.position)) {
        player.sendMessage("It's a little far with that strong current.");
        return;
    }
    player.sendMessage('It looks like a long distance, but you swim out into the water.');
    await onTheBankIfTheyLeave(player, () =>
        onObstacle(player, async () => {
            player.overrideStance(SWIMS);
            // One step of the way in the swimmer's gait, and they are in the water from wherever they stood
            const { x, y } = player.position;
            const [dx, dy] = [Math.sign(object.x - x), Math.sign(object.y + 8 - y)];
            await (dx || dy ? walkOver(player, dx, dy) : activeWorld.ticks(1));
            player.teleport(at(object.x, object.y + 7));
            player.instance.playGraphic(player.position, SPLASH, 0, 0);
            await activeWorld.ticks(1);
            await walkOver(player, 0, -3);
            player.overrideStance(DROWNS);
            player.sendMessage('The current is too strong, you feel yourself being pulled under');
            await activeWorld.ticks(4);
            if (!activeWorld.playerOnline(player)) {
                return;
            }
            player.overrideStance(null);
            player.sendMessage('You are washed downstream but feel lucky to be alive.');
            player.teleport(WASHED_UP.copy());
        }),
    );
};

const ROCK = { x: 2512, y: 3468 };
/** The river by the mound ("Maybe I can swim across here!"), which leads the way the rock does: 2009scape's WaterfallListeners has one swim for both. */
export const swimFromTheBank: objectInteractionActionHandler = action => swimToRock({ ...action, object: { ...action.object, ...ROCK } });

/** Round the rock's east, where the rope has the player end. */
const BY_THE_TREE = at(2513, 3468);
const THROWS_ROPE = 774;
const ROPE_FLIES = { id: 67, delay: 3 };
const ROPED_ROCK = 1997;
const ROPE_IN_THE_WATER = 1998;
const PIECES = 7;

/** The rope comes home with the player, piece by piece behind them, the first a tick after it is there and the last with the rock's own. */
export const ropeOnRock: itemOnObjectActionHandler = async ({ player, object }) => {
    if (player.position.y <= object.y) {
        player.sendMessage("You don't see that being any help.");
        return;
    }
    if (!areaContains(MOUND, player.position)) {
        player.sendMessage("You can't get a good shot from here.");
        return;
    }
    await onTheBankIfTheyLeave(player, () =>
        onObstacle(player, async () => {
            const { x, y } = player.position;
            await walkOver(player, object.x - x, object.y + PIECES + 1 - y);
            player.playAnimation(THROWS_ROPE);
            await activeWorld.ticks(1);
            player.instance.playGraphic(at(object.x, object.y + 6), ROPE_FLIES.id, 0, ROPE_FLIES.delay);
            await activeWorld.ticks(1);
            player.overrideStance(WADES);
            void player.instance.replaceGameObject(ROPED_ROCK, object, standsFor(PIECES + 1));
            for (let piece = 1; piece <= PIECES; piece++) {
                const rope = { ...object, objectId: ROPE_IN_THE_WATER, y: object.y + piece } as LandscapeObject;
                player.instance.spawnGameObject(rope);
                const { instance } = player;
                void activeWorld.ticks(standsFor(PIECES + 2 - piece)).then(() => instance.despawnGameObject(rope));
            }
            await walkOver(player, 0, object.y + 1 - player.position.y);
            const { position } = player;
            await walkOver(player, BY_THE_TREE.x - position.x, BY_THE_TREE.y - position.y);
            player.overrideStance(null);
        }),
    );
};

const fallsDown = async (player: Player): Promise<void> => {
    player.overhead('Ouch!');
    player.playSound(SPLASH_SOUND);
    player.teleport(WASHED_UP.copy());
};

// Lost City's fall from the tree; RuneScape's transcript has its lines ("You slip and tumble over the water fall."). UNVERIFIED (CQ-106): the ticks.
export const climbTree: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You slip and tumble over the water fall.');
    await fallsDown(player);
    if (await waitsThere(player, 2)) {
        player.sendMessage('You are washed up by the river side.');
        dealDamage(player, { damage: FALL_HURTS, atOnce: true });
    }
};

export const ropeOnTree: itemOnObjectActionHandler = async ({ player }) => {
    player.sendMessage('You tie the rope to the tree');
    if (await waitsThere(player, 1)) {
        player.sendMessage('and let your self down on to the ledge.');
        player.teleport(LEDGE.copy());
    }
};

export const getInBarrel: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You climb in the barrel and start rocking.');
    if (!(await waitsThere(player, 1))) {
        return;
    }
    // "Off" is the film's, 1:39; Lost City has "of"
    player.sendMessage('The barrel falls off the ledge.');
    if (await waitsThere(player, 1)) {
        player.teleport(WASHED_UP.copy());
    }
};

/** Nobody comes in without Glarial's amulet, on or about them. */
// Lost City's door, and the flood behind it; RuneScape's transcript has all their lines, and "The corridor flooded" its wiki's talk page of 1 November 2007.
// UNVERIFIED (CQ-106): the ticks, Lost City's alone.
export const openLedgeDoor: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('The door begins to open.');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    if (carries(player, AMULET) || player.isItemEquipped(AMULET)) {
        player.sendMessage('You walk through the door.');
        if (stageOf(player) === Stage.enteredTomb) {
            reach(player, Stage.enteredFalls);
        }
        player.teleport(BEHIND_THE_FALLS.copy());
        return;
    }
    player.sendMessage('Suddenly the corridor floods...');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    player.sendMessage('flushing you back into the river.');
    player.sendMessage('You tumble over the waterfall...');
    player.playSound(SPLASH_SOUND);
    player.teleport(WASHED_UP.copy());
    if (!(await waitsThere(player, 0))) {
        return;
    }
    player.overhead('Ouch!');
    if (await waitsThere(player, 1)) {
        player.sendMessage('and are washed up by the riverside.');
        dealDamage(player, { damage: FALL_HURTS, atOnce: true });
    }
};
