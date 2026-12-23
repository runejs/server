import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { depart } from '@plugins/combat/core/departure';
import { teleportBlocked } from '@plugins/combat/core/teleblock';
import { landByTeleport } from '@plugins/items/teleports/crossing';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * The teleport every lever that sends a player off ends with, as the game's normal teleport plays it: the cast
 * (714 `human_castteleport`), the teleport graphic over the player (111 at height 92) and its sound (200
 * `teleport_all`).
 */
export const TELEPORT_ANIMATION = 714;
export const TELEPORT_GRAPHIC = 111;
export const TELEPORT_GRAPHIC_HEIGHT = 92;
export const TELEPORT_SOUND = 200;
// 2400 `lever`
export const LEVER_SOUND = 2400;

/**
 * One lever's pull, tick by tick from the pull: what the player does as they pull, what the lever does, when the
 * teleport starts and when they arrive, and the line they arrive with.
 */
export interface LeverPull {
    animation: number;
    // The lever's own animation, for the levers that move as they are pulled
    leverAnimation?: number;
    // The lever's pulled-down object, shown for this many ticks, for the levers that swap rather than animate
    pulledDown?: { objectId: number; ticks: number };
    // Ticks after the pull the lever's sound plays; never when unset
    soundAt?: number;
    // Ticks after the pull the player is told they pulled it; at once when unset
    messageAt?: number;
    // Ticks after the pull the teleport is cast
    castAt: number;
    // Ticks after the pull the player arrives
    arriveAt: number;
    destination: Position;
    arrival: string;
}

/**
 * Whether a lever may send the player off: a Tele Block stops it (the OSRS wiki names the Wilderness and Mage Arena
 * levers), and so does an encounter the player may not leave, each telling them so.
 */
export const leverRefuses = (player: Player, destination: Position): boolean => {
    if (teleportBlocked(player)) {
        return true;
    }
    if (!player.lock.mayStandOn(destination)) {
        player.sendMessage(player.lock.leaveRefusal);
        return true;
    }
    return false;
};

const wait = async (player: Player, ticks: number): Promise<boolean> => {
    if (ticks <= 0) {
        return true;
    }
    try {
        await player.delayManager.applyDelay(ticks);
        return true;
    } catch {
        return false;
    }
};

/**
 * Pulls the lever and sends the player off as the pull says. The player is held from the pull to the arrival.
 */
export const pullLever = async (player: Player, lever: LandscapeObject, pull: LeverPull): Promise<void> => {
    if (leverRefuses(player, pull.destination)) {
        return;
    }
    player.playAnimation(pull.animation);
    if (pull.leverAnimation !== undefined) {
        player.instance.animateGameObject(lever, pull.leverAnimation);
    }
    if (pull.pulledDown) {
        void player.instance.replaceGameObject(pull.pulledDown.objectId, lever, pull.pulledDown.ticks);
    }

    let arrived = (): void => undefined;
    const steps: { at: number; run: () => void }[] = [
        {
            at: pull.castAt,
            run: () => {
                castTeleport(player);
                arrived = depart(player);
            },
        },
        { at: pull.arriveAt, run: () => undefined },
        { at: pull.messageAt ?? 0, run: () => player.sendMessage('You pull the lever...') },
    ];
    if (pull.soundAt !== undefined) {
        const soundAt = pull.soundAt;
        steps.push({ at: soundAt, run: () => player.playSound(LEVER_SOUND) });
    }
    steps.sort((a, b) => a.at - b.at);

    let tick = 0;
    for (const step of steps) {
        if (!(await wait(player, step.at - tick))) {
            player.stopAnimation();
            arrived();
            return;
        }
        tick = step.at;
        step.run();
    }
    landByTeleport(player, pull.destination);
    arrived();
    player.stopAnimation();
    player.sendMessage(pull.arrival);
};

const castTeleport = (player: Player): void => {
    player.playAnimation(TELEPORT_ANIMATION);
    player.playGraphics({ id: TELEPORT_GRAPHIC, delay: 0, height: TELEPORT_GRAPHIC_HEIGHT });
    player.playSound(TELEPORT_SOUND);
};
