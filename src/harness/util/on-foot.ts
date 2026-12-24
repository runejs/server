import type { PlayerChannel } from '../player';
import type { Scene } from '../scene';
import type { Lockstep } from '../time';
import { clickInView } from './click-in-view';

type Tile = [x: number, y: number];

/** Longer than any walk: from the Slayer Tower's doors to its stairs is nearly ninety tiles. */
const LONGEST_WALK = 200;
/** A player who has not moved for this long is stuck, or there: a lever holds one for six. */
const STILL_TICKS = 8;
/** How often a player clicks towards one place before giving up. */
const MOST_CLICKS = 4;

/** Gets a player about as a player does, by clicks alone: for the scenes that must not jump from one place to the next. */
export const onFoot = (scene: Scene, player: PlayerChannel, time: Lockstep) => {
    const where = (): [x: number, y: number, level: number] => {
        const { x, y, level } = scene.world.findPlayer(scene.username)!.position;
        return [x, y, level];
    };
    /** Waits until the player stands still, and gives where they stood on each tick. */
    const settle = async () => {
        const trail: string[] = [];
        for (let still = 0, ticks = 0; still < STILL_TICKS && ticks < LONGEST_WALK; ticks++) {
            const before = String(where());
            await time.advance(1);
            trail.push(String(where()));
            still = String(where()) === before ? still + 1 : 0;
        }
        return trail;
    };
    const find = async (id: number, [x, y]: Tile) =>
        (await player.look(16)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === x && e.at.y === y);
    return {
        where,
        /** Whether the thing with this id stands on this tile, as the player sees it. */
        sees: async (id: number, at: Tile): Promise<boolean> => !!(await find(id, at)),
        /** Walks there, and fails when it cannot be walked to. */
        walk: async ([x, y]: Tile) => {
            const from = where();
            const there = () => where()[0] === x && where()[1] === y;
            // The client goes a long way in pieces, and a player clicks again
            for (let clicks = 0; clicks < MOST_CLICKS && !there(); clicks++) {
                await player.walkTo(x, y);
                await settle();
            }
            if (!there()) {
                throw new Error(`Nobody can walk from ${from} to ${x},${y}: the player stands at ${where()}`);
            }
        },
        /** Uses the thing with this id on this tile, waits until the player stands still, and gives where they stood on each tick. */
        use: async (id: number, [x, y]: Tile, option: string) => {
            const thing = await find(id, [x, y]);
            if (!thing) {
                throw new Error(`No ${id} at ${x},${y} is seen from ${where()}`);
            }
            await clickInView(player, time, thing.ref, option);
            return settle();
        },
    };
};
