import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setVarbit } from '@engine/util/varbits';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { onObstacle, walkOverTo } from '@plugins/skills/agility/obstacles';
import { type Odds, wait, workLock } from './lock';
import { Seq, ThievingSound } from './thieving';

/**
 * The H.A.M. hideout's two locks, its trapdoor and its jail door, and the ladder back up. A lock is worked at by itself, a try
 * every seven ticks, until it gives or the player does something else. The trapdoor then stands open to that player alone
 * (varbit 235); the jail door only lets them through.
 *
 * Every tick, line, sound and animation is recorded (OSRS cap1723, cap3199, cap3275; the ladder, cap3202). The odds, with and
 * without a lockpick, are Jagex's charts on the OSRS wiki, the jail door's better with each try up to the fourth. The XP is its
 * pages' too.
 */
const TRAPDOOR = 'rs:object/5492';
const LADDER = 'rs:object/5493';
const JAIL_DOOR = 'rs:object/5501';
/** ham_thief: the 435's trapdoor shows open at 1, shut at anything else. */
const TRAPDOOR_VARBIT = 235;
const OPEN = 1;
const SHUT = 0;

const TRAPDOOR_ODDS: Odds = { byHand: [[10, 250]], withLockpick: [[60, 254]] };
const JAIL_DOOR_ODDS: Odds = {
    byHand: [
        [10, 252],
        [30, 273],
        [50, 294],
        [70, 315],
    ],
    withLockpick: [
        [60, 300],
        [80, 320],
        [100, 340],
        [120, 360],
    ],
};
const XP = 3.8;

/** From stepping towards the jail door's own tile to trying its lock, a tick after getting there. */
const ONTO_DOOR_TICKS = 2;

const HIDEOUT = new Position(3149, 9652, 0);
const BESIDE_TRAPDOOR = new Position(3165, 3251, 0);
const INSIDE_JAIL_DOOR = new Position(3183, 9611, 0);
const OUTSIDE_JAIL_DOOR = new Position(3182, 9611, 0);
const CLIMB_UP_ANIMATION = 828;
/** In client cycles: at the jail door the hand goes to the lock this long into the tick. */
const JAIL_DOOR_HAND_DELAY = 30;
const TRAPDOOR_SOUND = 'rs:sound/trapdoor_open';
const JAIL_DOOR_SOUND = 'rs:sound/iron_door_open';

const pickTrapdoor = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const attempt = 'You attempt to pick the lock on the trap door.';
    player.sendMessage(attempt);
    player.playSound(ThievingSound.LOCKED);
    try {
        await wait(player, 1);
    } catch {
        return;
    }
    const open = await workLock(player, {
        odds: TRAPDOOR_ODDS,
        attempt,
        success: 'You pick the lock on the trapdoor.',
        reach: () => player.playAnimation(Seq.SEARCH_CHEST),
        letGo: () => player.playAnimation(Seq.OPEN_CHEST),
    });
    if (open) {
        await player.delayManager.scriptDelay(0);
        player.playSound(ThievingSound.CHEST_OPEN);
        setVarbit(player, TRAPDOOR_VARBIT, OPEN);
        player.skills.addExp('thieving', XP);
    }
};

// UNVERIFIED (MF-34): the line on Open is the RuneScape wiki's, undated; and that the trapdoor stays open until climbed through
// or closed. A 2005-07 video would settle both.
const tryTrapdoor = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('This trapdoor seems totally locked.');
};

const closeTrapdoor = ({ player }: ObjectInteractionAction): void => setVarbit(player, TRAPDOOR_VARBIT, SHUT);

const climbDown = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage('You climb down through the trapdoor...');
    player.playSound(TRAPDOOR_SOUND);
    player.teleport(HIDEOUT);
    setVarbit(player, TRAPDOOR_VARBIT, SHUT);
    await player.delayManager.scriptDelay(0);
    player.sendMessage('... and enter a dimly lit cavern area.');
};

/** The last line comes the tick after one is up (OSRS 1723, 3202, 3275, four of four). */
const climbUp = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage('You climb up the ladder.');
    player.playAnimation(CLIMB_UP_ANIMATION);
    player.teleport(BESIDE_TRAPDOOR);
    await player.delayManager.scriptDelay(0);
    player.sendMessage("You leave the HAM Fanatics' Camp.");
};

const tryJailDoor = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('This door seems very secure.');
};

const pickJailDoor = async (action: ObjectInteractionAction): Promise<void> => {
    const { player } = action;
    // UNVERIFIED (MF-35): the lock cannot be picked from the outside (both wikis), but what it says there is not known; this is
    // Open's line, recorded from the inside. A video of someone trying it would settle it.
    if (player.position.x < INSIDE_JAIL_DOOR.x) {
        tryJailDoor(action);
        return;
    }
    if (!player.position.equals(INSIDE_JAIL_DOOR)) {
        void onObstacle(player, () => walkOverTo(player, INSIDE_JAIL_DOOR));
        try {
            // On the player's own queue like the tries after it, so that they are counted from the same point in the tick
            await wait(player, ONTO_DOOR_TICKS);
        } catch {
            return;
        }
    }
    const attempt = 'You attempt to pick the lock on the door.';
    player.sendMessage(attempt);
    player.playSound(ThievingSound.LOCKED);
    const open = await workLock(player, {
        odds: JAIL_DOOR_ODDS,
        attempt,
        success: 'You pick the lock on the prison door.',
        reach: () => player.playAnimation({ id: Seq.SEARCH_CHEST, delay: JAIL_DOOR_HAND_DELAY }),
        letGo: () => player.stopAnimation(),
    });
    if (open) {
        await onObstacle(player, () => walkOverTo(player, OUTSIDE_JAIL_DOOR));
        player.playSound(ThievingSound.CHEST_OPEN);
        player.playSound(JAIL_DOOR_SOUND);
        player.skills.addExp('thieving', XP);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:thieving_ham_hideout',
    hooks: [
        { type: 'object_interaction', objectIds: TRAPDOOR, options: 'pick-lock', walkTo: true, handler: pickTrapdoor },
        { type: 'object_interaction', objectIds: TRAPDOOR, options: 'open', walkTo: true, handler: tryTrapdoor },
        { type: 'object_interaction', objectIds: TRAPDOOR, options: 'close', walkTo: true, handler: closeTrapdoor },
        { type: 'object_interaction', objectIds: TRAPDOOR, options: 'climb-down', walkTo: true, handler: climbDown },
        { type: 'object_interaction', objectIds: LADDER, options: 'climb-up', walkTo: true, handler: climbUp },
        { type: 'object_interaction', objectIds: JAIL_DOOR, options: 'open', walkTo: true, handler: tryJailDoor },
        { type: 'object_interaction', objectIds: JAIL_DOOR, options: 'pick-lock', walkTo: true, handler: pickJailDoor },
    ],
};

export default plugin;
