import type { PlayerChannel } from '../player';
import type { Lockstep } from '../time';
import { clickInView } from './click-in-view';

type Tile = { x: number; y: number };
export type Opened = { name: string; at: Tile };

/** The client has at least this many tiles loaded around the player: a longer way is walked in hops. */
const HOP = 15;
/** A walk that brings the player no nearer for this many ticks has ended. */
const STANDS_STILL = 3;
/** What stands in a way and opens. */
const DOORS = /door|gate/i;
/** More doors than one way leads through. */
const MOST_DOORS = 12;

const between = (one: Tile, other: Tile): number => Math.max(Math.abs(one.x - other.x), Math.abs(one.y - other.y));
const hopTowards = (from: Tile, to: Tile): Tile => {
    const far = between(from, to);
    const part = Math.min(1, HOP / Math.max(far, 1));
    return { x: Math.round(from.x + (to.x - from.x) * part), y: Math.round(from.y + (to.y - from.y) * part) };
};

/**
 * Walks to a tile as a player does, by the client's own routes, and opens each closed door or gate that stands in the way with a
 * click; answers those, in order. Throws when the way ends short of the tile: a scene that goes from place to place with this
 * instead of a teleport finds a door that never opens. Far off it heads straight for the tile, so a way round something large
 * takes landmarks, each a walk of its own; `near` is how close to one will do, as its own tile may be a tree or water.
 */
export const walkOnFoot = async (player: PlayerChannel, time: Lockstep, to: Tile, near = 0): Promise<Opened[]> => {
    const opened: Opened[] = [];
    const where = async (): Promise<Tile> => (await player.look(0)).self.position;
    const stop = async (): Promise<Tile> => {
        let at = await where();
        for (let still = 0; still < STANDS_STILL; ) {
            await time.advance(1);
            const now = await where();
            still = between(now, at) === 0 ? still + 1 : 0;
            at = now;
        }
        return at;
    };
    const objects = async (): Promise<string> =>
        (await player.look(HOP)).entities
            .filter(seen => seen.type === 'object')
            .map(seen => `${seen.id}@${seen.at.x},${seen.at.y}`)
            .join();

    const nearestDoor = async (at: Tile) =>
        (await player.look(HOP)).entities
            .filter(seen => seen.type === 'object' && DOORS.test(seen.name ?? '') && seen.options.includes('Open'))
            .sort((one, other) => between(one.at, at) - between(other.at, at))[0];

    let from = await where();
    while (opened.length <= MOST_DOORS) {
        if (between(from, to) <= near) {
            return opened;
        }
        // Straight to it by the client's own route, winding as it may be, once the client has loaded that far
        const { blockedBy } = await player.walkTo(to.x, to.y).catch(() => {
            const hop = hopTowards(from, to);
            return player.walkTo(hop.x, hop.y);
        });
        const at = await stop();
        const nearer = between(at, to) < between(from, to);
        from = at;
        if (nearer) {
            continue;
        }
        const wanted = `No way on foot to ${to.x},${to.y}: it ends at ${at.x},${at.y}`;
        // The client names whatever opens nearest the tile, a wardrobe among them: then the nearest door to the player instead
        const shut = blockedBy && DOORS.test(blockedBy.name) ? blockedBy : await nearestDoor(at);
        if (!shut) {
            throw new Error(`${wanted}, and no door stands there.`);
        }
        const { ref, name, at: door } = shut;
        const before = await objects();
        await clickInView(player, time, ref, 'Open').catch(() => {
            throw new Error(`${wanted}, and nobody gets to open the ${name} at ${door.x},${door.y}.`);
        });
        from = await stop();
        // One that swings stands open; one the player is taken through has shut behind them
        if (between(from, at) === 0 && (await objects()) === before) {
            throw new Error(`${wanted}, and the ${name} at ${door.x},${door.y} does not open.`);
        }
        opened.push({ name: name ?? '', at: { x: door.x, y: door.y } });
    }
    throw new Error(`No way on foot to ${to.x},${to.y} through ${opened.length} doors.`);
};
