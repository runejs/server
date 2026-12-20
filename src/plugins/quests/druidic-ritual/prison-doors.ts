import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { onDoorAxis, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import type { LandscapeObject } from '@runejs/filestore';
import { SUIT_OF_ARMOUR } from './stages';

/**
 * The prison doors before the Cauldron of Thunder in Taverley Dungeon, 2004scape's prison_doors.rs2: two leaves
 * (2143 on the north, 2144 on the south, closing their west edge at 2889,9831 and 9830), and on the outside two suits
 * of armour (818, at 2887,9832 and 2887,9829). A player opening the doors from the outside wakes a suit that still
 * stands, the north one first: it is gone from its tile for 500 ticks, and a Suit of armour (453) stands there in its
 * place for as long and attacks the player. The doors do not open then. With both suits awake or dead, or from the
 * cauldron's side, the player goes through. As in 2004scape this is the world's, not the player's alone, and has
 * nothing to do with the quest's stage.
 */

/** The doors' leaves, closed and swung (2004scape's next_loc_stage: poshdooropen and prisondoor, nameless in the 435 cache). */
export const PRISON_DOORS = { left: 2144, right: 2143, leftOpen: 1546, rightOpen: 1541 };

/** The dark knight's suit of armour beside the doors. */
const SUIT_LOC = 818;
/** 2004scape's $northern_position and $southern_position, in the order they wake. */
export const SUITS_AT = [new Position(2887, 9832, 0), new Position(2887, 9829, 0)];
/** 2004scape's loc_del and npc_add durations. */
export const AWAKE_TICKS = 500;

export const SUIT_COMES_TO_LIFE = 'Suddenly the suit of armour comes to life!';

/** The first suit still standing outside the doors, as the player's world has it. */
const standingSuit = (player: Player): LandscapeObject | null => {
    for (const at of SUITS_AT) {
        const { object } = activeWorld.findObjectAtLocation(player, SUIT_LOC, at);
        if (object) {
            return object;
        }
    }
    return null;
};

/** The suit is off its tile for {@link AWAKE_TICKS}, and the one that came to life gone by then too. */
const awaken = async (player: Player, suit: LandscapeObject): Promise<void> => {
    const instance = player.instance;
    void instance.hideGameObjectTemporarily(suit, AWAKE_TICKS);
    player.sendMessage(SUIT_COMES_TO_LIFE);
    const awake: Npc = await activeWorld.spawnNpc(SUIT_OF_ARMOUR, new Position(suit.x, suit.y, suit.level), 'EAST', 0, instance, {
        respawn: false,
    });
    turnOn(awake, player);
    await activeWorld.ticks(AWAKE_TICKS);
    if (awake.exists && !isDying(awake)) {
        awake.despawn();
    }
};

export const openPrisonDoor: objectInteractionActionHandler = async ({ player, object }) => {
    // 2004scape's ~check_axis: the player on the doors' own column is on the cauldron's side
    const inside = onDoorAxis(player, object);
    const suit = inside ? null : standingSuit(player);
    if (suit) {
        void awaken(player, suit);
        return;
    }
    await walkThroughDoubleDoor(player, object, PRISON_DOORS, inside);
};
