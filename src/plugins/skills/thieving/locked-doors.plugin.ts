import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { hitpointsOf, maxHitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import type { LandscapeObject } from '@runejs/filestore';
import * as data from '../../../../data/config/thieving.json';
import { type Odds, workLock } from './lock';
import { Seq, ThievingSound } from './thieving';

/**
 * The doors a thief picks (Lost City's locked_door.rs2): locked from one side, open from the other. Pick-lock rolls
 * the door's success chart (the OSRS wiki's, Jagex's figures); a door with a trap rolls that too, and hurts on a
 * miss. A door that needs a lockpick can also have one used on it. The cells of Port Sarim's jail are worked at until they
 * give, better with each try up to the fourth (lock.ts).
 */

const { messages, sounds } = data.lockedDoors;
type LockedDoor = Omit<(typeof data.lockedDoors.doors)[number], 'chance' | 'tries'> & {
    /** The roll of a lock tried once a click. */
    chance?: number[];
    /** The rolls of one that is worked at until it gives. */
    tries?: Odds;
    tool?: string;
    gate?: boolean;
    mirror?: boolean;
    inversed?: boolean;
    swingTicks?: number;
    trap?: { chance: number[]; percent: number; of: string; above?: number };
};

const doors = new Map<number, LockedDoor>(data.lockedDoors.doors.map(door => [door.object, door as unknown as LockedDoor]));

const thievingLevel = (player: Player): number => player.skills.getLevel('thieving');

/** Lost City's `$locked`: the player is on the door's own side, which is shut unless the door is the other way about. */
const lockedFrom = (player: Player, object: LandscapeObject, door: LockedDoor): { entering: boolean; locked: boolean } => {
    const entering = onDoorAxis(player, object);
    return { entering, locked: door.inversed ? !entering : entering };
};

const goThrough = (player: Player, object: LandscapeObject, door: LockedDoor, entering: boolean): Promise<void> =>
    walkThroughDoor(player, object, door.leaf, entering, {
        mirrored: door.mirror ?? false,
        sound: door.gate ? sounds.gate : sounds.door,
        ticks: door.swingTicks,
    });

/** A trap on the lock, sprung on a missed roll: a share of the player's current or full hitpoints. No line is known (MF-23). */
const springTrap = (player: Player, trap: NonNullable<LockedDoor['trap']>): void => {
    if (statRandom(thievingLevel(player), trap.chance[0], trap.chance[1])) {
        return;
    }
    const hitpoints = hitpointsOf(player);
    if (trap.above !== undefined && hitpoints <= trap.above) {
        return;
    }
    const of = trap.of === 'max' ? maxHitpointsOf(player) : hitpoints;
    dealDamage(player, { damage: Math.floor((of * trap.percent) / 100) });
};

const open = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const door = doors.get(object.objectId)!;
    const { entering, locked } = lockedFrom(player, object, door);
    if (locked) {
        player.sendMessage(messages.locked);
        player.playSound(sounds.locked);
        return;
    }
    player.sendMessage(messages.through);
    await goThrough(player, object, door, entering);
};

const pickLock = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const door = doors.get(object.objectId)!;
    const { entering, locked } = lockedFrom(player, object, door);
    if (!locked) {
        player.sendMessage(messages.unlocked);
        player.sendMessage(messages.through);
        await goThrough(player, object, door, entering);
        return;
    }
    if (door.tool && !player.hasItemInInventory(door.tool)) {
        player.sendMessage('You need a lockpick for this lock.');
        return;
    }
    if (door.tries) {
        const attempt = 'You attempt to pick the lock on the door.';
        player.sendMessage(attempt);
        player.playSound(ThievingSound.LOCKED);
        const open = await workLock(player, {
            odds: door.tries,
            attempt,
            success: 'You pick the lock on the prison door.',
            reach: () => player.playAnimation(Seq.SEARCH_CHEST),
            letGo: () => player.stopAnimation(),
        });
        if (open) {
            player.skills.addExp('thieving', door.xp);
            await goThrough(player, object, door, entering);
        }
        return;
    }
    player.sendMessage(messages.attempt);
    if (thievingLevel(player) < door.level) {
        void player.sendMessage(`You need level ${door.level} Thieving to pick this lock.`, true);
        return;
    }
    if (door.trap) {
        springTrap(player, door.trap);
    }
    const [low, high] = door.chance!;
    if (!statRandom(thievingLevel(player), low, high)) {
        player.sendMessage(messages.fail);
        return;
    }
    player.sendMessage(messages.success);
    player.skills.addExp('thieving', door.xp);
    await goThrough(player, object, door, entering);
};

const objectIds = [...doors.keys()];

export default {
    pluginId: 'rs:thieving_locked_doors',
    hooks: [
        { type: 'object_interaction', objectIds, options: 'open', walkTo: true, handler: open },
        { type: 'object_interaction', objectIds, options: 'pick-lock', walkTo: true, handler: pickLock },
        {
            type: 'item_on_object',
            objectIds: data.lockedDoors.doors.filter(door => (door as LockedDoor).tool).map(door => door.object),
            itemIds: 'rs:lockpick',
            walkTo: true,
            handler: (action: ObjectInteractionAction) => pickLock(action),
        },
    ],
} as ContentPlugin;
