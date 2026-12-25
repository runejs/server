import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { isDying } from '@plugins/combat/core/combat-state';
import { teleportBlocked } from '@plugins/combat/core/teleblock';
import { landByTeleport } from '@plugins/items/teleports/crossing';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * The Wilderness obelisks (24 April 2006): four stones around a pad of three tiles by three. Touching one lights all four,
 * and eleven ticks later whoever stands on the pad is taken to the pad of an obelisk drawn at random.
 *
 * Ticks, ids and sounds are three OSRS recordings' (captures 464, 3886 and 3889, all at stones of the 435's own ids), the
 * same in each; Lost City 377's obelisks.rs2 has the centres, and any of the six as the destination, this one included, as
 * the OSRS wiki does.
 *
 * UNVERIFIED (OO-1): the line on landing is OSRS's of 2023 to 2025, where the OSRS wiki writes "teleports you somewhere in
 * the Wilderness!"; and that a player lands on any tile of the pad, which is where all three recorded trips ended. Lost
 * City has neither. A 2006 video of a trip would settle the line.
 */
export const OBELISKS: Readonly<Record<number, { x: number; y: number }>> = {
    14826: { x: 2980, y: 3866 },
    14827: { x: 3035, y: 3732 },
    14828: { x: 3106, y: 3794 },
    14829: { x: 3156, y: 3620 },
    14830: { x: 3227, y: 3667 },
    14831: { x: 3307, y: 3916 },
};
const LIT_STONE = 14825;
/** How far each stone stands from the middle, both ways, and how far the pad reaches. */
export const STONE_REACH = 2;
const PAD_REACH = 1;

// UNVERIFIED (MT-64), heard in no recording and on no film: wilderness_teleport by Jagex's name for the sound alone.
const LIT_SOUND = 204;
const LIT_SOUND_DELAY = 10;
/** human_wilderness_portal, and wilderness_portal on every tile of the pad. */
const LEAVE_ANIMATION = 3945;
const LEAVE_GRAPHIC = 661;
const LEAVE_GRAPHIC_HEIGHT = 92;

const LIT_TICKS = 10;
const LEAVE_AT = 11;
const LEAVE_TICKS = 2;

const around = ({ x, y }: { x: number; y: number }, offsets: number[]): Position[] =>
    offsets.flatMap(dx => offsets.map(dy => new Position(x + dx, y + dy, 0)));
const stonesOf = (centre: { x: number; y: number }): Position[] => around(centre, [-STONE_REACH, STONE_REACH]);
const padOf = (centre: { x: number; y: number }): Position[] => around(centre, [-PAD_REACH, 0, PAD_REACH]);

/** The obelisks lit in each instance: two players touching stones of one in the same tick light it once. */
const lit = new WeakMap<WorldInstance, Set<number>>();

const takeAway = async (player: Player, to: { x: number; y: number }): Promise<void> => {
    // Waits for whatever holds the player, as the game's queue does
    await player.tickQueue.requestTicks({ ticks: 0 });
    if (isDying(player) || teleportBlocked(player)) {
        return;
    }
    player.interaction.cancel();
    player.walkingQueue.clear();
    player.playAnimation(LEAVE_ANIMATION);
    await player.delayManager.applyDelay(LEAVE_TICKS);
    const landing = new Position(to.x + randomBetween(-PAD_REACH, PAD_REACH), to.y + randomBetween(-PAD_REACH, PAD_REACH), 0);
    if (landByTeleport(player, landing)) {
        player.stopAnimation();
        player.sendMessage('Ancient magic teleports you to a place within the wilderness!');
    }
};

/** Lights the obelisk a stone belongs to, and takes away whoever stands on its pad when its time comes. */
export const activate = async (player: Player, stone: LandscapeObject): Promise<void> => {
    const { instance } = player;
    const centre = OBELISKS[stone.objectId];
    const burning = lit.get(instance) ?? new Set<number>();
    lit.set(instance, burning);
    if (burning.has(stone.objectId)) {
        return;
    }
    burning.add(stone.objectId);
    for (const { x, y, level } of stonesOf(centre)) {
        void instance.replaceGameObject(LIT_STONE, { ...stone, x, y, level }, LIT_TICKS);
        player.playSound(LIT_SOUND, 1, LIT_SOUND_DELAY);
    }

    await schedule(LEAVE_AT);
    burning.delete(stone.objectId);
    const pad = padOf(centre);
    for (const tile of pad) {
        instance.playGraphic(tile, LEAVE_GRAPHIC, LEAVE_GRAPHIC_HEIGHT);
    }
    const destinations = Object.values(OBELISKS);
    const to = destinations[randomBetween(0, destinations.length - 1)];
    const onPad = activeWorld
        .findNearbyPlayers(new Position(centre.x, centre.y, 0), STONE_REACH * 2 + 1, instance.instanceId)
        .filter(({ position }) => pad.some(tile => tile.equals(position)));
    for (const passenger of onPad) {
        // Rejected when the passenger logs out on the way
        takeAway(passenger, to).catch(() => undefined);
    }
};
