import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { waitsThere } from '@plugins/quests/waits-there';
import { KEYS, METALS, TRIMS, keyOf } from './chests';
import { stateOf } from './stages';

/**
 * The ways into and about the shades' catacombs: mortton_catacombs.rs2, and OSRS 1858, t15238 to 15304. Its messages are on films of 25 July 2006
 * and 26 May 2007 too. Old School shows no leaf at the doors within, where Lost City and the 435 have one.
 */
const ENTRANCE = { left: { id: 4132, open: 4134 }, right: { id: 4133, open: 4135 } } as const;
export const ENTRANCES = [ENTRANCE.left.id, ENTRANCE.right.id];
const LEFT_AT = new Position(3485, 3320, 0);
const RIGHT_AT = new Position(3484, 3320, 0);
const OPEN_TICKS = 2;
const REACHES = 832;

const INSIDE = new Position(3493, 9725, 0);
const OUTSIDE = new Position(3485, 3322, 0);

/** The doors by their metal, in the order of {@link METALS}; whoever has a key as good opens one on the way in, and anybody a bronze one. */
export const DOORS = [4106, 4107, 4108, 4109];
const LEAF = 4110;
/** The bronze door by which one comes in leads out again. */
const WAY_OUT = new Position(3493, 9726, 0);

const hasAnyKey = (player: Player): boolean => KEYS.some(key => player.inventory.has(key));
const hasKeyFor = (player: Player, kind: number): boolean =>
    METALS.slice(kind).some(metal => TRIMS.some(trim => player.inventory.has(keyOf(metal, trim))));

export const goesIn = async ({ player }: ObjectInteractionAction | ItemOnObjectAction): Promise<void> => {
    if (!stateOf(player).knowsLair || !hasAnyKey(player)) {
        player.sendMessage('The door seems locked. Perhaps you need a key.');
        player.playSound('rs:sound/locked');
        return;
    }
    player.sendMessage('You use your Shade key to unlock the door.');
    player.playAnimation(REACHES);
    // Heard as it is unlocked, and not only when it stays shut (t15240)
    player.playSound('rs:sound/locked');
    if (!(await waitsThere(player, 0))) {
        return;
    }
    player.playSound('rs:sound/iron_door_open');
    for (const [{ id, open }, at] of [
        [ENTRANCE.left, LEFT_AT],
        [ENTRANCE.right, RIGHT_AT],
    ] as const) {
        const { object } = activeWorld.findObjectAtLocation(player, id, at);
        if (object) {
            void player.instance.replaceGameObject(open, object, OPEN_TICKS);
        }
    }
    if (await waitsThere(player, 0)) {
        player.teleport(INSIDE);
    }
};

const goesOut = async (player: Player): Promise<void> => {
    if (!player.position.equals(WAY_OUT)) {
        player.walkingQueue.clear();
        player.walkingQueue.add(WAY_OUT.x, WAY_OUT.y);
    }
    // The script waits for the step, whether there is one to take or not
    await activeWorld.ticks(1);
    if (!player.inWorld || isDying(player) || !player.position.equals(WAY_OUT)) {
        return;
    }
    player.sendMessage('You make your way back out of the Shade tombs.');
    player.teleport(OUTSIDE);
};

export const opensDoor = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (object.x === WAY_OUT.x && object.y === WAY_OUT.y) {
        await goesOut(player);
        return;
    }
    const isEntering = onDoorAxis(player, object);
    const kind = DOORS.indexOf(object.objectId);
    if (isEntering && kind > 0 && !hasKeyFor(player, kind)) {
        player.sendMessage('You need a key to open this door.');
        return;
    }
    player.sendMessage(isEntering ? 'You open the ominous tomb door.' : 'You walk back through the ominous door.');
    await walkThroughDoor(player, object, LEAF, isEntering, { sound: 'rs:sound/grate_open' });
};
