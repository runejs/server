import { gameId } from '@engine/config/item-keys';
import { tabIndex } from '@engine/interface/interface-state';
import { activeWorld } from '@engine/world';
import type { CameraTarget } from '@engine/world/actor/player/camera';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { Glide, onObstacle, tick, walkOverTo } from '@plugins/skills/agility/obstacles';
import * as data from '../../../data/config/magic-carpets.json';
import { showTabs } from './ship';

/**
 * A ride on one of Ali Morrisane's magic carpets (5 July 2005), as OSRS records each of them tile by tile
 * (data/config/magic-carpets.json) and a film of 10 March 2007 shows one (YouTube, VXwMnz9tTUs, at 0:36): onto the rug, down,
 * up into the air, three tiles a tick over whatever is below, down again and a step off.
 */

/** Jagex's names, by Lost City 377: the last is the one between its fellows that holds the carpet and goes round (2261). */
const Seq = { RISE: 2262, LAND: 2263, SIT_DOWN: 2266, RIDE: 2261 } as const;
const Sound = { DESCEND: 1195, RISE: 1196 } as const;
const JINGLE = 'rs:jingle_132';
const CARPET = 'rs:magic_carpet';
/** Not 0, and the rug on the ground is gone: on the film it is the one the rider flies off on. */
const RUG_VARP = 499;
const TABS_LEFT_OPEN: ReadonlySet<number> = new Set([tabIndex.friends, tabIndex.ignores, tabIndex.music]);
const FACING = { N: Glide.NORTH, E: Glide.EAST, S: Glide.SOUTH, W: Glide.WEST } as const;

type Step = [at: number, x: number, y: number, fromX?: number, fromY?: number, facing?: keyof typeof FACING, cycles?: number];
interface Ride {
    ticks: number;
    cameraFree: number;
    camera: { at: number | 'start'; from: number[]; to: number[]; speed?: number[] }[];
    turns: number[][];
    steps: Step[];
}
const rides = data.rides as unknown as Record<string, Ride>;

export const rideBetween = (from: string, to: string): Ride | undefined => rides[`${from}>${to}`];

/** Where a ride sets off from, on the rug, and where the rider steps off it. */
const RUGS: Record<string, [number, number]> = {
    shantay_pass: [3308, 3110],
    bedabin_camp: [3180, 3044],
    pollnivneach_north: [3349, 3003],
    pollnivneach_south: [3351, 2942],
    uzer: [3469, 3113],
    nardah: [3401, 2916],
    sophanem: [3285, 2813],
    menaphos: [3245, 2813],
};

const target = ([x, y, height]: number[]): CameraTarget => ({ x, y, height });

const placeCamera = (player: Player, ride: Ride, at: number | 'start'): void => {
    const view = ride.camera.find(each => each.at === at);
    if (!view) {
        return;
    }
    const speed = view.speed && { base: view.speed[0], scale: view.speed[1] };
    player.camera.moveTo(target(view.from), speed);
    player.camera.lookAt(target(view.to), speed);
};

/** One tick's flight: a glide, or two tiles as at a run, in the air over anything. */
const fly = (player: Player, [, x, y, fromX, fromY, facing, cycles]: Step): void => {
    const to = new Position(x, y, 0);
    const queue = player.walkingQueue;
    queue.clear();
    if (facing !== undefined && fromX !== undefined && fromY !== undefined) {
        player.exactMove(to, cycles ?? 30, FACING[facing], false, 0, new Position(x + fromX, y + fromY, 0));
        return;
    }
    queue.valid = true;
    queue.forced = true;
    queue.speed = 'run';
    queue.add(x, y);
};

/** Flies the player, who cannot do anything else and whom nobody can hurt, from one station to another. */
export const rideCarpet = async (player: Player, from: string, to: string): Promise<void> => {
    const ride = rideBetween(from, to)!;
    const [, lastX, lastY] = ride.steps[ride.steps.length - 1];
    const stepOff = new Position(lastX + 1, lastY, 0);
    // A player who is lost on the way has paid, and is found where they were going
    const stopListening = player.onLogout(() => player.teleport(stepOff));
    let flying = true;
    const landed = (): void => {
        flying = false;
        player.walkingQueue.clear();
        player.walkingQueue.speed = null;
        player.playAnimation(null);
        player.overrideStance(null);
        player.showInHand(null);
        player.outgoingPackets.updateClientConfig(RUG_VARP, 0);
        player.camera.reset();
        showTabs(player, true, TABS_LEFT_OPEN);
    };
    const flight = async (): Promise<void> => {
        placeCamera(player, ride, 'start');
        await walkOverTo(player, new Position(...RUGS[from], 0));
        player.music.jingle(JINGLE);
        await activeWorld.ticks(2);
        if (!player.inWorld) {
            return;
        }
        showTabs(player, false, TABS_LEFT_OPEN);
        player.playAnimation(Seq.SIT_DOWN);
        await tick();

        player.playAnimation(Seq.RISE);
        player.playSound(Sound.RISE);
        player.overrideStance(scriptedStance(Seq.RIDE, Seq.RIDE));
        player.showInHand(gameId(CARPET));
        player.outgoingPackets.updateClientConfig(RUG_VARP, 1);
        const steps = new Map(ride.steps.map(step => [step[0], step]));
        const turns = new Map(ride.turns.map(([at, animation, delay]) => [at, { id: animation, delay }]));
        for (let at = 0; at < ride.ticks && player.inWorld; at++) {
            if (at === ride.cameraFree) {
                player.camera.reset();
            }
            placeCamera(player, ride, at);
            const step = steps.get(at);
            if (step) {
                fly(player, step);
            }
            const turn = turns.get(at);
            if (turn) {
                player.playAnimation(turn);
            }
            await tick();
        }
        if (!player.inWorld) {
            return;
        }
        player.playAnimation(Seq.LAND);
        player.playSound(Sound.DESCEND);
        await tick();
        landed();
        await walkOverTo(player, stepOff);
    };
    try {
        await onObstacle(player, flight, { unhurt: true });
    } finally {
        stopListening();
        // Something went wrong on the way: they are set down where they were going, as they were before
        if (flying && player.inWorld) {
            landed();
            player.teleport(stepOff);
        }
    }
};
