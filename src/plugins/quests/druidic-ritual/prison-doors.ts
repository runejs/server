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
 * The prison doors before the Cauldron of Thunder in Taverley Dungeon: two leaves (2143 on the north, 2144 on the south, closing
 * their west edge at 2889,9831 and 9830), and on the outside two suits of armour (818, at 2887,9832 and 2887,9829). A player opening
 * them from the outside wakes a suit that still stands, and the doors do not open then: the one beside the leaf they clicked, and on
 * the next click the other. The suit is gone from its tile and a Suit of armour (453) stands there in the same tick; the tick after it
 * turns on the player. With no suit standing, though both be awake, or from the cauldron's side, the player goes through. This is
 * the world's, not the player's alone, and has nothing to do with the quest's stage.
 *
 * As on a film of 22 July 2006 (n8RIbXtW5V4, 3:26 to 4:04) and in OSRS recordings 3250 (t1860) and 3279 (t4354), where Lost City
 * 377's prison_doors.rs2 always wakes the north one first, and says so for each.
 */

/** The doors' leaves, closed and swung (Lost City 377's next_loc_stage: poshdooropen and prisondoor, nameless in the 435 cache). */
export const PRISON_DOORS = { left: 2144, right: 2143, leftOpen: 1546, rightOpen: 1541 };
/** iron_door_open: Lost City 377's, and in recording 3250. */
const DOORS_SOUND = 'rs:sound/iron_door_open';

/** The dark knight's suit of armour beside the doors. */
const SUIT_LOC = 818;
/** The suit beside each leaf. */
export const SUIT_BESIDE: Record<number, Position> = {
    [PRISON_DOORS.right]: new Position(2887, 9832, 0),
    [PRISON_DOORS.left]: new Position(2887, 9829, 0),
};
// UNVERIFIED (CQ-56): how long a suit is awake: Lost City 377's loc_del and npc_add. In recording 3250 both stand again after 813 ticks.
// A film or recording of the doors watched that long would settle it.
export const AWAKE_TICKS = 500;

// UNVERIFIED (CQ-56): that the second suit's waking is silent for as long as the first is off its tile, rather than for a time. A film or
// recording of the second clicked awake much later would settle it.
export const SUIT_COMES_TO_LIFE = 'Suddenly the suit of armour comes to life!';

/** The suits still standing outside the doors, as the player's world has them, the one beside the clicked leaf first. */
const standingSuits = (player: Player, leafId: number): LandscapeObject[] => {
    const beside = SUIT_BESIDE[leafId];
    const other = Object.values(SUIT_BESIDE).find(at => at !== beside)!;
    return [beside, other]
        .map(at => activeWorld.findObjectAtLocation(player, SUIT_LOC, at).object)
        .filter((suit): suit is LandscapeObject => !!suit);
};

/** The suit is off its tile for {@link AWAKE_TICKS}, and the one that came to life gone by then too. */
const awaken = async (player: Player, suit: LandscapeObject): Promise<void> => {
    const instance = player.instance;
    void instance.hideGameObjectTemporarily(suit, AWAKE_TICKS);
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
    // Lost City 377's ~check_axis: the player on the doors' own column is on the cauldron's side
    const inside = onDoorAxis(player, object);
    const standing = inside ? [] : standingSuits(player, object.objectId);
    const [suit] = standing;
    if (suit) {
        if (standing.length === Object.keys(SUIT_BESIDE).length) {
            player.sendMessage(SUIT_COMES_TO_LIFE);
        }
        void awaken(player, suit);
        return;
    }
    await walkThroughDoubleDoor(player, object, PRISON_DOORS, inside, DOORS_SOUND);
};
