import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { landingAround } from '@engine/world/map/landing';
import { Position } from '@engine/world/position';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { END_TICKS, blowFalls, endBegins, goesOnFighting, isBlowTick, isLastOfRound } from './arena';

/**
 * A hunt of Tamayu's as the player sees it: from six places round the fight, or, when he is armed for it, from up to five of them and then the
 * end. The cameras are the recording's to the tile and the tick (OSRS 75, t4523 to 4548, t4599 to 4630), and Lost City 289's.
 */
const SEES_FROM = new Position(2520, 4568, 0);
const LOOKS_AT = { x: 2523, y: 4567, height: 160 };
const CAMERAS = [
    [2518, 4571],
    [2524, 4575],
    [2525, 4563],
    [2529, 4567],
    [2530, 4571],
    [2528, 4564],
].map(([x, y]) => ({ x, y, height: 350 }));
const SPEED = { base: 232, scale: 232 };
/** Between two pictures of a hunt that comes to nothing. */
const PICTURE_TICKS = 4;

const SEES_END_FROM = new Position(2537, 4568, 0);
const LOOKS_AT_END = { x: 2541, y: 4565, height: 320 };
const END_CAMERA = { x: 2552, y: 4566, height: 700 };

/** Where the player finds themselves after the end; after another hunt it is beside him. */
const AFTER_THE_END = new Position(2848, 3040, 0);
const BESIDE_HIM = 4;

const looks = ({ camera }: Player, from: (typeof CAMERAS)[number], at: typeof LOOKS_AT): void => {
    camera.lookAt(at, SPEED);
    camera.moveTo(from, SPEED);
};

const until = async (isIt: () => boolean): Promise<void> => {
    do {
        await activeWorld.ticks(1);
    } while (!isIt());
};

/** False once the player has left the world: there is nobody to show it to. */
const pictures = async (player: Player, isEndingWell: boolean): Promise<boolean> => {
    const isHere = (): boolean => activeWorld.playerOnline(player);
    if (!isEndingWell) {
        await activeWorld.ticks(1);
        for (const camera of CAMERAS) {
            if (!isHere()) {
                return false;
            }
            looks(player, camera, LOOKS_AT);
            await activeWorld.ticks(PICTURE_TICKS);
        }
        return isHere();
    }
    await until(isBlowTick);
    for (let shown = 0; shown === 0 || !isLastOfRound(); shown++) {
        if (!isHere()) {
            return false;
        }
        looks(player, CAMERAS[shown], LOOKS_AT);
        await until(isBlowTick);
    }
    if (!isHere()) {
        return false;
    }
    blowFalls();
    // On the map that is loaded already (t4613 sends no other), or the old camera would be put back first
    player.jumpTo(SEES_END_FROM.copy());
    looks(player, END_CAMERA, LOOKS_AT_END);
    void endBegins();
    await activeWorld.ticks(END_TICKS);
    return isHere();
};

/**
 * Takes the player along, and back again, whatever becomes of them there; `onEnd` is done as the end has been seen, or as they leave the
 * world in the middle of it. Whether they are back to hear more.
 */
export const seesHunt = async (player: Player, tamayu: Position, isEndingWell: boolean, onEnd: () => void): Promise<boolean> => {
    const hold = player.lock.hold('cutscene');
    const comesBack = evenIfTheyLeave(player, () => {
        hold.release();
        player.camera.reset();
        player.teleport(isEndingWell ? AFTER_THE_END.copy() : landingAround(tamayu, BESIDE_HIM, player.instance));
        if (isEndingWell) {
            onEnd();
        }
    });
    try {
        player.teleport(SEES_FROM.copy());
        player.face(new Position(LOOKS_AT.x, LOOKS_AT.y, 0), false);
        void goesOnFighting();
        return await pictures(player, isEndingWell);
    } finally {
        comesBack();
    }
};
