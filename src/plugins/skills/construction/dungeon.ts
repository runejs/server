import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { LandscapeObject } from '@runejs/filestore';
import type { Home } from './home';
import { type OwnedRoom, kindOf } from './owned-house';
import type { Piece, Spot } from './rooms';
import { watchHouses } from './visits';

/**
 * What the second option of a throne room's lever turns on: "Challenge mode activates any monsters and traps in your Oubliette/dungeon if you have one"
 * (Jagex's manual, article 2578, 2 November 2006), and in PvP mode the players may fight each other there besides (article 2572, 28 August 2006). It
 * lasts until the lever ends it, building mode in between or not, and while its owner builds, all rests (OSRS, rsprox 2877 ticks 939 to 1147).
 */
export type Mode = 'challenge' | 'pvp';
const modes = new WeakMap<Home, Mode>();

export const modeOf = (home: Home): Mode | undefined => modes.get(home);

interface DungeonWatcher {
    /** Its monsters and traps are up. */
    wakes?: (home: Home) => void;
    /** They are down again. */
    rests?: (home: Home) => void;
    /** A tick has gone by with them up: everybody has taken their steps in it. */
    tick?: (home: Home) => void;
}
const watchers: DungeonWatcher[] = [];
export const watchDungeons = (watcher: DungeonWatcher): void => void watchers.push(watcher);

/** What is built on a spot. */
export const pieceOn = ({ pieces }: OwnedRoom, spot: Spot): Piece | undefined => spot.pieces.find(({ key }) => key === pieces[spot.key]);

/** Every spot of a house with a monster on it. */
export const monstersOf = (home: Home): { room: OwnedRoom; spot: Spot; piece: Piece }[] =>
    home.house.rooms.flatMap(room =>
        kindOf(room).spots.flatMap(spot => {
            const piece = pieceOn(room, spot);
            return piece?.npc ? [{ room, spot, piece }] : [];
        }),
    );

/** Goes on for as long as this waking lasts. */
const wakings = new WeakMap<Home, symbol>();
const stayAwake = async (home: Home): Promise<void> => {
    const waking = Symbol('waking');
    wakings.set(home, waking);
    for (;;) {
        await activeWorld.ticks(1);
        if (!home.manned || wakings.get(home) !== waking) {
            return;
        }
        watchers.forEach(({ tick }) => tick?.(home));
    }
};

const settle = (home: Home): void => {
    const awake = modes.has(home) && !home.building;
    if (awake === home.manned) {
        return;
    }
    home.manned = awake;
    monstersOf(home).forEach(({ room, spot }) => home.showSpot(room, spot));
    watchers.forEach(({ wakes, rests }) => (awake ? wakes : rests)?.(home));
    if (awake) {
        void stayAwake(home);
    }
};

export const setMode = (home: Home, mode?: Mode): void => {
    if (mode) {
        modes.set(home, mode);
    } else {
        modes.delete(home);
    }
    settle(home);
};
watchHouses({ built: settle, ownerOut: home => setMode(home) });

/** Everybody who is in a room, or on any of these tiles of it. */
export const playersOn = (home: Home, tiles: Pick<LandscapeObject, 'x' | 'y' | 'level'>[]): Player[] =>
    [...home.instance.players.values()].filter(({ position }) =>
        tiles.some(({ x, y, level }) => x === position.x && y === position.y && level === position.level),
    );
