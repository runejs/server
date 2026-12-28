import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { waitsThere } from '@plugins/quests/waits-there';
import { onObstacle, walkOver } from '@plugins/skills/agility/obstacles';
import { takeExactly } from '@plugins/travel/fare';
import type { LandscapeObject } from '@runejs/filestore';
import { LEDGE, WASHED_UP, onTheBankIfTheyLeave } from './river';
import { AMULET, EMPTY_URN, FALLS_KEY, QUEST_ID, Stage, URN, carries, isDone, reach, stageOf, stateOf, update } from './stages';

/**
 * Behind the falls: the key, the doors, the six pillars, Glarial's statue and the chalice. quest_waterfall.rs2 and waterfall_pillars.rs2.
 *
 * The pillars' room stands three times on the map: as it is walked into, raised, and under water.
 */
const at = (x: number, y: number): Position => new Position(x, y, 0);
/** By the door of the room as it is walked into, and of the raised one. */
const FIRST_ROOM = at(2566, 9901);
const RAISED_ROOM = at(2604, 9901);
const RAISED_ROOM_FROM_X = 2600;
const BEFORE_THE_CHALICE = at(2603, 9914);
const UNDER_WATER = at(2539, 9914);

export const searchFallsCrate: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You search the crate');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    if (carries(player, FALLS_KEY)) {
        player.sendMessage('but find nothing');
        return;
    }
    player.sendMessage('and find a large key');
    giveOrDrop(player, { itemId: gameId(FALLS_KEY), amount: 1 });
};

export const backToTheLedge: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('You open the door and walk through.');
    player.teleport(LEDGE.copy());
};

const DOOR_OPEN = 2003;
const UPPER_DOOR = { x: 2566, y: 9901 };
const LOCKED_BOTH_WAYS_BELOW_Y = 9895;
const isUpperDoor = ({ x, y }: LandscapeObject): boolean => x === UPPER_DOOR.x && y === UPPER_DOOR.y;

/** The raised room's door leads where the first one's does. */
const outOfTheRaisedRoom = async (player: Player, door: LandscapeObject): Promise<void> => {
    if (door.x > RAISED_ROOM_FROM_X && (await waitsThere(player, 2))) {
        player.teleport(FIRST_ROOM.copy());
    }
};

export const openFallsDoor: objectInteractionActionHandler = async ({ player, object }) => {
    if (onDoorAxis(player, object) || player.position.y < LOCKED_BOTH_WAYS_BELOW_Y) {
        player.sendMessage('The door is locked.');
        return;
    }
    await walkThroughDoor(player, object, DOOR_OPEN, false);
    await outOfTheRaisedRoom(player, object);
};

export const keyOnFallsDoor: itemOnObjectActionHandler = async ({ player, object }) => {
    player.sendMessage('You open the door and walk through.');
    const entering = onDoorAxis(player, object);
    await walkThroughDoor(player, object, DOOR_OPEN, entering);
    if (!isUpperDoor(object)) {
        await outOfTheRaisedRoom(player, object);
        return;
    }
    if (stageOf(player) === Stage.enteredFalls) {
        reach(player, Stage.enteredPillars);
    } else if (entering && stageOf(player) >= Stage.placedAmulet && (await waitsThere(player, 1))) {
        player.teleport(RAISED_ROOM.copy());
    }
};

const PILLARS = [
    { x: 2562, y: 9910 },
    { x: 2562, y: 9912 },
    { x: 2562, y: 9914 },
    { x: 2569, y: 9910 },
    { x: 2569, y: 9912 },
    { x: 2569, y: 9914 },
];
export const RUNES = ['rs:air_rune', 'rs:earth_rune', 'rs:water_rune'];
export const RUNES_IN_ALL = PILLARS.length * RUNES.length;
const PUFF = { id: 86, height: 160 };

export const runeOnPillar: itemOnObjectActionHandler = async ({ player, object, item }) => {
    const pillar = PILLARS.findIndex(({ x, y }) => x === object.x && y === object.y);
    const rune = RUNES.find(key => gameId(key) === item.itemId);
    if (pillar === -1 || !rune) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    const placed = `${pillar}:${rune}`;
    if (stateOf(player).runes.includes(placed)) {
        player.sendMessage('You remember putting that type of rune there.');
        return;
    }
    takeExactly(player, [rune, 1]);
    // On the stand before a word is said of it: a player who is gone the next tick has not lost it
    update(player, { runes: [...stateOf(player).runes, placed] });
    player.sendMessage('You place the rune on the stand.');
    if (await waitsThere(player, 0)) {
        player.sendMessage('The rune stone disappears in a puff of smoke.');
        player.instance.playGraphic(at(object.x, object.y), PUFF.id, PUFF.height, 0);
    }
};

/** human_rockfall, and the rock. */
const STRUCK = { id: 529, delay: 20 };
const ROCK = { id: 74, height: 0, delay: 20 };
const BOULDER_HURTS = 20;
// UNVERIFIED (CQ-106): the boulder has no source but Lost City, and how it shakes is its guess. A film of the amulet given too soon would settle it
const SHAKE = [0, 0, 5, 100] as const;

export const amuletOnGlarial: itemOnObjectActionHandler = async ({ player }) => {
    if (!(await waitsThere(player, 0))) {
        return;
    }
    if (stageOf(player) !== Stage.enteredPillars) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    player.sendMessage('You place the amulet around the neck of the statue.');
    if (stateOf(player).runes.length === RUNES_IN_ALL) {
        if (!(await waitsThere(player, 2))) {
            return;
        }
        player.sendMessage('You hear a loud rumble from beneath...');
        if (!(await waitsThere(player, 2)) || player.removeFirstItem(AMULET) === -1) {
            return;
        }
        player.sendMessage('The ground raises up before you!');
        player.teleport(BEFORE_THE_CHALICE.copy());
        reach(player, Stage.placedAmulet);
        return;
    }
    player.sendMessage('You hear a loud rumble...');
    player.sendMessage('A large boulder hits you on the head!');
    player.outgoingPackets.shakeCamera(...SHAKE);
    player.playAnimation(STRUCK);
    player.playGraphics(ROCK);
    const isThere = await waitsThere(player, 2);
    if (activeWorld.playerOnline(player)) {
        player.outgoingPackets.resetCamera();
    }
    if (isThere) {
        dealDamage(player, { damage: BOULDER_HURTS, atOnce: true });
    }
};

const OLD_ASHES = 'The chalice only contains some old ashes.';
/** human_drowning and human_whirlpool. */
const DROWNS = scriptedStance(773, 765);
const WHIRLS = scriptedStance(528, 528);
const WHIRLS_FOR = 10;

/** With nothing in return, the river comes for it. */
// Lost City's flood; RuneScape's transcript has all its lines, and "Just don't take treasure before putting the urn in the chalice" its wiki's talk page of
// 9 February 2008. UNVERIFIED (CQ-106): the ticks, Lost City's alone.
export const takeTreasure: objectInteractionActionHandler = async ({ player }) => {
    if (isDone(player)) {
        player.sendMessage(OLD_ASHES);
        return;
    }
    player.sendMessage('You hear the gushing of water.');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    player.sendMessage('Water floods into the cavern.');
    await onTheBankIfTheyLeave(player, () =>
        onObstacle(player, async () => {
            player.overrideStance(DROWNS);
            player.teleport(UNDER_WATER.copy());
            await activeWorld.ticks(1);
            await walkOver(player, 0, -2);
            await walkOver(player, 1, -1);
            player.overrideStance(WHIRLS);
            await activeWorld.ticks(WHIRLS_FOR);
            if (!activeWorld.playerOnline(player)) {
                return;
            }
            player.overrideStance(null);
            player.sendMessage('You are washed downstream but feel lucky to be alive.');
            player.teleport(WASHED_UP.copy());
        }),
    );
};

const SLOTS_WANTED = 5;

export const ashesInChalice: itemOnObjectActionHandler = async ({ player }) => {
    if (isDone(player)) {
        player.sendMessage(OLD_ASHES);
        return;
    }
    if (player.inventory.getOpenSlotCount() < SLOTS_WANTED) {
        player.sendMessage('You do not have enough free space for the reward, you will need 5 free slots to');
        player.sendMessage('accept it.');
        return;
    }
    player.sendMessage('You carefully pour the ashes into the chalice');
    if (!(await waitsThere(player, 0))) {
        return;
    }
    player.sendMessage('as you remove the Treasure of Baxtorian.');
    if (!(await waitsThere(player, 2)) || player.removeFirstItem(URN) === -1) {
        return;
    }
    giveOrDrop(player, { itemId: gameId(EMPTY_URN), amount: 1 });
    ['The chalice remains standing.', 'Inside you find a mithril case', 'containing 40 seeds,', 'two diamonds and two gold bars.'].forEach(
        line => player.sendMessage(line),
    );
    player.setQuestProgress(QUEST_ID, 'complete');
};
