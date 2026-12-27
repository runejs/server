import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { random, randomBetween } from '@engine/util/rng';
import { getVarbitMorphIndex, setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { directionOf } from '@plugins/skills/agility/obstacles';
import { EXPERIENCE, TRAP_EXPERIENCE, chanceOf } from './deeds';
import { TOMB, Varbit, chamberIn, doors, leavesTomb, putIn } from './game';
import { CHAMBERS, levelFor } from './rooms';

/** From chamber to chamber: the spears one comes in by, and the four doors onward (sections 3, 6 and 7 of the page: 365 traps and 867 tries at a door). */
const Seq = { WORKS_AT_IT: 832, THROWN_BACK: 846, DOOR_OPENS: 4338 };
const Sound = {
    STONE: 'rs:sound/ntk_stone_door_locked',
    DISARMED: 'rs:sound/disarm_trap',
    SPEARS: 'rs:sound/speartrap',
    FALLS: 'rs:sound/fall_land',
    AT_THE_DOOR: 'rs:sound/stone_door_locked',
    OPENS: 'rs:sound/coffin_open',
};
const LOCKPICK = 'rs:lockpick';
const OPENS_HEARD = 5;
/** The four onward of every chamber, and the varbit by which each stands open. */
export const DOORS = ['rs:object/16539', 'rs:object/16540', 'rs:object/16541', 'rs:object/16542'];

const comesOff = (player: Player, deed: Parameters<typeof chanceOf>[0], chamber: number): boolean =>
    random() < chanceOf(deed, chamber, player.skills.getLevel('thieving'));

/** UNVERIFIED (PP-18): how much the spears take. 2 or 3 and 1 to 3 by the RuneScape wiki of August 2006, 1 to 4 by that of March 2007 and since. */
const SPEARS_TAKE = [1, 4] as const;
const THROWN = { from: 10, to: 30 };

export const passesSpears = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const chamber = chamberIn(player);
    if (chamber === undefined) {
        return;
    }
    const [dx, dy] = CHAMBERS[chamber].through;
    player.sendMessage('You carefully try to temporarily deactivate the trap mechanism.');
    await player.delayManager.scriptDelay(0);
    player.playAnimation(Seq.WORKS_AT_IT);
    player.playSound(Sound.STONE);
    await player.delayManager.scriptDelay(1);
    player.playAnimation(Seq.WORKS_AT_IT);
    await player.delayManager.scriptDelay(1);
    if (chamberIn(player) !== chamber) {
        return;
    }
    if (comesOff(player, 'trap', chamber)) {
        player.sendMessage('You deactivate the trap!');
        player.playSound(Sound.DISARMED);
        // Two tiles at once and then one, both shown at a walk, and free the tick after
        const { x, y, level } = player.position;
        player.jumpTo(new Position(x + 2 * dx, y + 2 * dy, level));
        await player.delayManager.scriptDelay(0);
        // Their time may be up in any of these ticks
        if (chamberIn(player) !== chamber) {
            return;
        }
        player.jumpTo(new Position(x + 3 * dx, y + 3 * dy, level));
        await player.delayManager.scriptDelay(0);
        if (chamberIn(player) !== chamber) {
            return;
        }
        setVarbit(player, Varbit.TRAP, 0);
        player.skills.addExp('thieving', TRAP_EXPERIENCE);
        await player.delayManager.scriptDelay(0);
        return;
    }
    player.sendMessage('You fail to deactivate the trap.');
    const { x, y, level } = player.position;
    player.exactMove(new Position(x - dx, y - dy, level), THROWN.to, directionOf(dx, dy), false, THROWN.from);
    player.playAnimation({ id: Seq.THROWN_BACK, delay: THROWN.from });
    player.playSound(Sound.SPEARS);
    player.playSound(Sound.FALLS, 1, THROWN.from);
    dealDamage(player, { damage: randomBetween(...SPEARS_TAKE), atOnce: true });
};

/** Asked at every way out of a chamber (recorded in 1843, t2255 and t2713). */
export const asksToLeave = async (player: Player): Promise<void> => {
    let isSure = false;
    await dialogue(
        [player],
        [
            text => 'Do you really want to leave the Tomb?',
            options =>
                titled('Leave the Tomb?', [
                    "Yes, I'm out of here.",
                    [execute(() => (isSure = true))],
                    "Ah, I think I'll stay a little longer.",
                    [],
                ]),
        ],
    );
    // Whoever stands in there, with a game on or without
    if (isSure && areaContains(TOMB, player.position)) {
        leavesTomb(player);
    }
};

/**
 * UNVERIFIED (PP-21): the four of the last chamber, which are taken for ways out. In no recording did anybody click one; a page of 2010 speaks of "leaving by the
 * various exits" there. A film of the eighth chamber would settle it.
 */
export const triesDoor = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const chamber = chamberIn(player);
    const door = DOORS.indexOf(`rs:object/${object.objectId}`);
    if (chamber === undefined || door === -1) {
        return;
    }
    if (chamber === CHAMBERS.length - 1) {
        await asksToLeave(player);
        return;
    }
    const leadsOn = doors.leadsOn(chamber, door);
    if (getVarbitMorphIndex(Varbit.DOORS[door], player.metadata.configs) === 1 && !leadsOn) {
        player.sendMessage("You've already opened this door and it leads to a dead end.");
        return;
    }
    if (leadsOn && player.skills.getLevel('thieving') < levelFor(chamber + 1)) {
        await dialogue([player], [text => `You require a Thieving skill of ${levelFor(chamber + 1)} to open this door.`]);
        return;
    }
    const hasLockpick = player.inventory.has(LOCKPICK);
    player.sendMessage(
        hasLockpick
            ? 'You use your lockpick and attempt to open the door.'
            : 'You attempt to open the door. Lockpicks would make it easier...',
    );
    player.playAnimation(Seq.WORKS_AT_IT);
    player.playSound(Sound.AT_THE_DOOR);
    const deed = hasLockpick ? 'doorWithLockpick' : 'door';
    if (!comesOff(player, deed, chamber)) {
        player.sendMessage('Your attempt fails.');
        return;
    }
    setVarbit(player, Varbit.DOORS[door], 1);
    player.instance.animateGameObject(object, Seq.DOOR_OPENS);
    activeWorld.playLocationSound(
        new Position(object.x, object.y, object.level),
        player.instance.instanceId,
        Sound.OPENS,
        1,
        OPENS_HEARD,
        OPENS_HEARD,
    );
    player.skills.addExp('thieving', EXPERIENCE[deed][chamber] ?? 0);
    await player.delayManager.scriptDelay(2);
    if (chamberIn(player) !== chamber) {
        return;
    }
    if (leadsOn) {
        putIn(player, chamber + 1);
    } else {
        player.sendMessage('This door leads to a dead end.');
    }
};
