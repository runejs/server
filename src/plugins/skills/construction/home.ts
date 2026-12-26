import type { Player } from '@engine/world/actor/player/player';
import { WorldInstance } from '@engine/world/instances';
import { ComposedMap, LEVELS, type MapPiece, PIECE } from '@engine/world/map/composed-map';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import {
    GROUND_PLANE,
    type OwnedHouse,
    type OwnedRoom,
    type Place,
    beyond,
    houseOf,
    kindOf,
    leadsDown,
    planeOf,
    roomAt,
} from './owned-house';
import { roofOver } from './roofs';
import { NOTHING, type Spot, hasDoorway, mapCornerOf, opposite, spotOf } from './rooms';
import { DUNGEON_DOORWAY, WINDOW_SPACE, inStyle, styles } from './styles';

/**
 * A house somebody is in: an instance whose map is put together from its rooms. The rooms come from the game's map with everything in them that can be
 * built on; what the owner has built stands in its place, and out of building mode the rest is gone and the doorways have doors.
 */

/** Where houses stand, each in an instance of its own: past the end of the game's map. */
const PLOT = { x: 6400, y: 6400 };
/** The rooms' places on the plot each way, the first garden's in the middle: seven rooms, the most, fit whichever way they go. */
const PLOT_ROOMS = 13;
const MIDDLE = 6;
/** What lies around the rooms: grass, or sand or snow by the style. */
const GROUND = { x: 1864, y: 5056 };
/**
 * What lies below them where there is no dungeon: a storey of nothing, for the client has each floor stand so high above the one below it, and one with
 * nothing below it stands a storey too low beside a room over the dungeon. Recorded below every such place, 3,182 of them in 85 maps of houses, never
 * turned (OSRS, zone 252,713 on level 2: this piece). Its lowest level alone has a floor, which would be seen.
 */
const EARTH: MapPiece = { from: { x: 1888, y: 5064, level: 2 }, turn: 0, shut: true };

/** Whose a chapel is, by its icon; Saradomin's without one, as Bob's altar is too. */
const godOf = (room: OwnedRoom): string =>
    kindOf(room)
        .spots.flatMap(({ key, pieces }) => pieces.filter(piece => piece.key === room.pieces[key]))
        .find(({ god }) => god)?.god ?? 'saradomin';

/** What stands in a room where the map has this object: the same, another, or null for nothing; a guard that is about does not stand there. */
export const standsFor = (
    { objectId, orientation }: Pick<LandscapeObject, 'objectId' | 'orientation'>,
    house: OwnedHouse,
    room: OwnedRoom,
    building: boolean,
    manned = false,
): number | null => {
    const style = styles[house.style];
    const kind = kindOf(room);
    const next = roomAt(house, beyond(room, orientation));
    const outside = !next || kindOf(next).open;
    const aWindow = objectId === WINDOW_SPACE || objectId === style.chapelWindow;
    if (aWindow && !outside) {
        // Plain wall with another room behind it (on film: WeXMyY1Xn1s, 14 August 2006, 3:52 to 5:18)
        return style.wall;
    }
    const spot = spotOf(kind, objectId);
    if (spot) {
        const piece = spot.pieces.find(({ key }) => key === room.pieces[spot.key]);
        if (manned && piece?.npc) {
            return null;
        }
        const lived = building ? undefined : piece?.lived;
        const objects = lived ?? piece?.looks?.[room.directed?.[spot.key] ?? godOf(room)] ?? piece?.objects;
        const built = !outside && piece?.inside !== undefined ? piece.inside : objects?.[spot.hotspots.indexOf(objectId)];
        if (built === NOTHING) {
            return null;
        }
        return built ?? (building ? objectId : aWindow ? style.window : null);
    }
    if (kind.waiting.includes(objectId)) {
        return null;
    }
    if (aWindow) {
        return style.window;
    }
    const leaf = style.doors[objectId];
    if ((leaf === undefined && objectId !== DUNGEON_DOORWAY) || building) {
        return objectId;
    }
    if (kind.open) {
        return null;
    }
    if (outside) {
        // Nobody steps out of an upper floor, or into the earth
        return room.level === 0 ? leaf : style.wall;
    }
    return hasDoorway(kindOf(next), next.turn, opposite(orientation)) ? null : style.wall;
};

/** The pieces a house's map is put together from, by plane and place on the plot. */
export const piecesFor = (house: OwnedHouse): (MapPiece | null)[][][] => {
    const style = styles[house.style];
    const around: (MapPiece | null)[] = [];
    around[GROUND_PLANE - 1] = EARTH;
    around[GROUND_PLANE] = { from: inStyle(style, GROUND), turn: 0 };
    const pieces = Array.from({ length: LEVELS }, (_, plane) =>
        Array.from({ length: PLOT_ROOMS }, () => Array.from({ length: PLOT_ROOMS }, () => around[plane] ?? null)),
    );
    for (const room of house.rooms) {
        pieces[planeOf(room)][MIDDLE + room.x][MIDDLE + room.y] = {
            from: inStyle(style, mapCornerOf(kindOf(room), leadsDown(house, room))),
            turn: room.turn,
        };
        const roof = roofOver(house, room);
        if (roof) {
            pieces[planeOf(room) + 1][MIDDLE + room.x][MIDDLE + room.y] = { from: inStyle(style, roof.from), turn: roof.turn };
        }
    }
    return pieces;
};

const homes = new WeakMap<WorldInstance, Home>();

export class Home {
    public readonly instance: WorldInstance;
    /** Whether the monsters of its dungeon are about, and not in their places as things (dungeon.ts). */
    public manned = false;

    public constructor(
        public readonly owner: Player,
        public building: boolean,
    ) {
        this.instance = new WorldInstance(`house:${owner.username}`);
        homes.set(this.instance, this);
        this.compose();
    }

    public get house(): OwnedHouse {
        return houseOf(this.owner)!;
    }

    /** Puts the house together as it is now, for everybody in it. What lies on the floor stays. */
    public compose(): void {
        const map = new ComposedMap(PLOT, piecesFor(this.house));
        this.instance.composeMap(map);
        map.allObjects.forEach(object => this.stand(object));
    }

    /** Has what is built on a spot now stand there, or its hotspots, for everybody in the house: with a chapel's icon, all that takes after it. */
    public showSpot(room: OwnedRoom, { hotspots, pieces }: Spot): void {
        const all = pieces.some(({ god }) => god);
        this.hotspotsIn(room)
            .filter(({ objectId }) => all || hotspots.includes(objectId))
            .forEach(object => this.stand(object));
    }

    /** Has something else stand for what stands in the house, until what is built there is shown again: a chest open, a burner lit. */
    public swap(object: LandscapeObject, objectId: number): LandscapeObject {
        const now = { ...object, objectId };
        this.instance.despawnGameObject(object);
        this.instance.spawnGameObject(now);
        return now;
    }

    /** What stands on a hotspot of the map now, if something stands for it. */
    public standingOn({ x, y, level, type, orientation }: LandscapeObject): LandscapeObject | undefined {
        const { mods } = this.instance.getTileModifications(new Position(x, y, level));
        return mods.spawnedObjects.find(object => object.type === type && object.orientation === orientation);
    }

    /** Puts in place of one of the map's objects what should stand for it now. */
    private stand(object: LandscapeObject): void {
        const room = this.roomOf(object);
        const instead = room ? standsFor(object, this.house, room, this.building, this.manned) : object.objectId;
        const { mods } = this.instance.getTileModifications(new Position(object.x, object.y, object.level));
        const alike = ({ type, orientation }: LandscapeObject): boolean => type === object.type && orientation === object.orientation;
        const standing = mods.spawnedObjects.find(alike);
        const hidden = mods.hiddenObjects.some(alike);
        if (standing) {
            this.instance.despawnGameObject(standing);
        }
        if (instead === object.objectId) {
            if (hidden) {
                this.instance.showGameObject(object);
            }
            return;
        }
        if (!hidden) {
            this.instance.hideGameObject(object);
        }
        if (instead !== null) {
            this.instance.spawnGameObject({ ...object, objectId: instead });
        }
    }

    /** Which place of the plot a tile is in, there being a room or not. */
    public placeOf({ x, y, level }: { x: number; y: number; level: number }): Place {
        return { x: Math.floor((x - PLOT.x) / PIECE) - MIDDLE, y: Math.floor((y - PLOT.y) / PIECE) - MIDDLE, level: level - GROUND_PLANE };
    }

    public roomOf(tile: { x: number; y: number; level: number }): OwnedRoom | undefined {
        return roomAt(this.house, this.placeOf(tile));
    }

    /** The spot a hotspot or a built piece is on, by its tile: the same chair may stand on three. */
    public spotAt({ x, y, level, type }: LandscapeObject): Spot | undefined {
        const room = this.roomOf({ x, y, level });
        const hotspots = room ? this.hotspotsIn(room).filter(object => object.x === x && object.y === y && object.type === type) : [];
        return hotspots.map(({ objectId }) => spotOf(kindOf(room!), objectId)).find(Boolean);
    }

    /** The south-west tile of a place. */
    public cornerOf({ x, y }: Place): { x: number; y: number } {
        return { x: PLOT.x + (MIDDLE + x) * PIECE, y: PLOT.y + (MIDDLE + y) * PIECE };
    }

    /** The map's own objects in a room, hidden or not: what is built on, and what stands for it. */
    public hotspotsIn(place: Place): LandscapeObject[] {
        return this.instance.map!.allObjects.filter(object => {
            const { x, y, level } = this.placeOf(object);
            return x === place.x && y === place.y && level === place.level;
        });
    }
}

/** The house a player is in, their own or not. */
export const homeOf = (player: Player): Home | undefined => homes.get(player.instance);

/** The house a player is in, if it is their own: the same player, not one of their name who was here before they logged out. */
export const ownHomeOf = (player: Player): Home | undefined => {
    const home = homeOf(player);
    return home?.owner === player ? home : undefined;
};
