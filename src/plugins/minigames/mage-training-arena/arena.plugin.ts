import type { areaEnterActionHandler } from '@engine/action/pipe/area-enter.action';
import type { areaLeaveActionHandler } from '@engine/action/pipe/area-leave.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerDeathRulesActionHandler } from '@engine/action/pipe/player-death-rules.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { spawnedItemInteractionHandler } from '@engine/action/pipe/spawned-item-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { revive } from '@plugins/combat/core/death';
import { onDestroyed } from '@plugins/items/item-rules';
import { setWayBackRule } from '@plugins/random-events/core/rooms';
import { setTelegrabRule } from '@plugins/skills/magic/telegrab-rules';
import { CHAMBER } from './chamber';
import { GRAVEYARD } from './graveyard';
import { isHat } from './hat';
import { PLAYGROUND } from './playground';
import { loseAll } from './points';
import { ENTRANCE, EXIT_PORTAL, addRoom, allRooms, leaveThingsBehind, refusalOf, roomAt } from './rooms';
import { STATUE, THEATRE, grabStatue, observe, resetStatue } from './theatre';

/**
 * The Mage Training Arena: the way in, the four portals and whatever takes one out of a room again. The rules are those of Jagex's manual,
 * article 2334, 9 December 2006; ticks, places and lines are an OSRS recording's (1757).
 */
const DOORWAY = 'rs:object/10721';
const DOORWAY_LIGHT = 3024;
const DOORWAY_SOUND = 'rs:sound/light_beam_start';

[THEATRE, CHAMBER, PLAYGROUND, GRAVEYARD].forEach(addRoom);

const throughDoorway: objectInteractionActionHandler = ({ player, object, position: { x, y, level } }) => {
    // Two tiles in the one tick, from one side to the other
    const to = new Position(x, player.position.y < y ? y + 1 : y - 1, level);
    player.instance.animateGameObject(object, DOORWAY_LIGHT);
    player.playSound(DOORWAY_SOUND);
    if (!player.walkingQueue.runOnto(to)) {
        player.jumpTo(to);
    }
};

const enter: objectInteractionActionHandler = ({ player, object }) => {
    const room = allRooms().find(({ portal }) => portal === `rs:object/${object.objectId}`)!;
    const refusal = refusalOf(player, room);
    if (refusal) {
        player.sendMessage(refusal);
        return;
    }
    player.sendMessage(`You've entered the ${room.name}.`);
    room.begin(player);
};

/**
 * Whether they go all the same, having been warned.
 *
 * UNVERIFIED (MTA-13): how they are asked, a box and then yes or no. A film of 2006-07 of it would settle it.
 */
const goesAllTheSame = async (player: Player, warning: string): Promise<boolean> => {
    let goes = false;
    await dialogue([player], [text => warning, options => ['Yes.', [execute(() => (goes = true))], 'No.', []]]);
    return goes;
};

const exit: objectInteractionActionHandler = async ({ player }) => {
    const room = roomAt(player.position);
    const warning = room?.warnsOf?.(player);
    if (room && (!warning || (await goesAllTheSame(player, warning))) && roomAt(player.position) === room) {
        player.teleport(room.out.copy());
    }
};

/** Puts one who is in a room, and has no part in it, at the entrance. */
const toEntrance = (player: Player): void => {
    if (!player.hasLeft && roomAt(player.position)?.has(player) === false) {
        player.teleport(ENTRANCE.copy());
    }
};

// Its room is over for one whom a random event takes away, and what it gives is not to lie there
setWayBackRule('mage-training-arena', (_, from) => (roomAt(from) ? ENTRANCE.copy() : undefined));

/** Somebody is in a room who did not come by its portal, whatever brought them there: it is not on for them, and they stand at the entrance. */
const strayed: areaEnterActionHandler = ({ player, to }) => {
    if (roomAt(to)?.has(player) === false) {
        void schedule(1).then(() => toEntrance(player));
    }
};

/** Gone, by the portal, a teleport or a death: nobody has the room's things outside it. */
const left: areaLeaveActionHandler = ({ player, from }) => {
    const room = roomAt(from);
    if (room) {
        room.end(player);
        leaveThingsBehind(player, room);
    }
};

/** "You will be teleported to the entrance and retain all the items you entered with" (2334). */
const deathRules: playerDeathRulesActionHandler = ({ player, rules }) => {
    const room = roomAt(player.position);
    if (room) {
        room.dies?.(player);
        rules.dropItems = false;
        rules.respawnAt = ENTRANCE.copy();
    }
};

/** Nobody comes into the world in a room, whichever way they left it there. */
const onLogin: playerInitActionHandler = ({ player }) => {
    player.onLogout(() => roomAt(player.position)?.end(player));
    const room = roomAt(player.position) ?? allRooms().find(({ wasIn }) => wasIn?.(player));
    if (!room) {
        return;
    }
    if (hitpointsOf(player) === 0) {
        // They left the world as they died
        room.dies?.(player);
        revive(player);
    }
    void schedule(1).then(() => toEntrance(player));
};

const observes: spawnedItemInteractionHandler = ({ player, worldItem }) => void observe(player, worldItem);
const resets: spawnedItemInteractionHandler = ({ player, worldItem }) => resetStatue(player, worldItem);

setTelegrabRule('mage-training-arena', grabStatue);
onDestroyed('mage-training-arena', (player, itemId) => {
    if (isHat(itemId)) {
        loseAll(player);
        roomAt(player.position)?.showPoints(player);
    }
});

export default {
    pluginId: 'rs:mage_training_arena',
    hooks: [
        // Before a death saved halfway is finished: one in a room costs nothing
        { type: 'player_init', priority: 100, handler: onLogin },
        { type: 'object_interaction', objectIds: DOORWAY, options: 'enter', walkTo: true, handler: throughDoorway },
        {
            type: 'object_interaction',
            objectIds: allRooms().map(({ portal }) => portal),
            options: 'enter',
            walkTo: true,
            // Two ticks from the last step to the room, and back (recorded)
            scriptArriveDelay: true,
            handler: enter,
        },
        { type: 'object_interaction', objectIds: EXIT_PORTAL, options: 'enter', walkTo: true, scriptArriveDelay: true, handler: exit },
        { type: 'area_enter', areas: allRooms().flatMap(({ areas }) => areas), handler: strayed },
        { type: 'area_leave', areas: allRooms().flatMap(({ areas }) => areas), handler: left },
        { type: 'player_death_rules', handler: deathRules },
        { type: 'spawned_item_interaction', itemIds: STATUE, options: 'observe', walkTo: false, handler: observes },
        { type: 'spawned_item_interaction', itemIds: STATUE, options: 'reset', walkTo: false, handler: resets },
    ],
} satisfies ContentPlugin;
