import type { ObjectRef } from '@engine/action/hook/hook-refs';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findObject } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * Taverley Dungeon's two locks: the cells of the Black Knights' jail, whose key the jailer drops, and the gate to the dungeon's
 * deep half, whose key Velrak gives (Jagex's manual, article 2600, 2 November 2006). A key is used on its lock and kept. Nobody
 * is shut in: from the inside both open without a key.
 *
 * Lost City 377's jail_doors.rs2; the lines, the sound and every tick are recorded so (OSRS 3279, ticks 4493 to 4614), and the
 * gate unlocked is on film (zBtXSi_jRYM, 4 July 2006, at 5:40).
 */
const LOCKS: { lock: ObjectRef; key: string }[] = [
    { lock: 'rs:object/2631', key: 'rs:jail_key' },
    { lock: 'rs:object/2623', key: 'rs:dusty_key' },
];
/** The leaf that both swing to: Lost City's ctratgatea (37) but without its Open, as no leaf OSRS records at such a door can be clicked. */
const OPEN_LEAF = 1541;
const UNLOCKS = 'rs:sound/iron_door_open';

const nameOf = (lock: LandscapeObject): string => (findObject(lock.objectId)?.name ?? 'door').toLowerCase();

const goThrough = (player: Player, lock: LandscapeObject): Promise<void> =>
    walkThroughDoor(player, lock, OPEN_LEAF, onDoorAxis(player, lock), { sound: UNLOCKS });

const open = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    // On the lock's own row or column, the player stands outside
    if (onDoorAxis(player, object)) {
        player.sendMessage(`This ${nameOf(object)} is locked.`);
        return;
    }
    player.sendMessage(`The ${nameOf(object)} locks shut behind you.`);
    await goThrough(player, object);
};

const unlockWith =
    (key: string): itemOnObjectActionHandler =>
    async ({ player, object, item }) => {
        if (item.itemId !== gameId(key)) {
            player.sendMessage('Nothing interesting happens.');
            return;
        }
        player.sendMessage(`You unlock the ${nameOf(object)}.`);
        await goThrough(player, object);
    };

export default {
    pluginId: 'rs:taverley_jail_and_gate',
    hooks: LOCKS.flatMap(({ lock, key }) => [
        { type: 'object_interaction', objectIds: lock, options: 'open', walkTo: true, handler: open },
        { type: 'item_on_object', objectIds: [lock], walkTo: true, handler: unlockWith(key) },
    ]),
} as ContentPlugin;
