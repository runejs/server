import { findObject } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * A map put together from pieces of the game's own, eight tiles square and turned as wished: a house of rooms, say. An instance that has
 * one ({@link WorldInstance.composeMap}) is that place for everybody in it: it is what their clients are sent, its walls are what stops them, and its
 * objects are what their clicks find. The pieces are copied, so nothing done there touches the map they come from.
 *
 * No piece may be from under a bridge, which the game's map keeps a level up: {@link raise} would not lower its walls.
 *
 * The client turns the pieces itself, so all sums here are its own (Landscape.java: getRotatedTileX and Y, getRotatedObjectX and Y).
 */

/** The levels of the map, and the side of a piece. */
export const LEVELS = 4;
export const PIECE = 8;

export interface MapPiece {
    /** Any tile of the piece of the game's map that is copied, on its level. */
    from: { x: number; y: number; level: number };
    /** Quarter turns to the right. */
    turn: number;
    /** It is drawn, and nobody walks there: what only holds up the floor above it, say. */
    shut?: true;
}

/** A map as a client is sent it, piece by piece: what has none is black. */
export interface MapOfPieces {
    /** The piece of the game's map that lies under a tile of the world. */
    pieceAt(tile: { x: number; y: number; level: number }): MapPiece | null;
}

/**
 * The world's own map where it stands, and nothing of it beyond these tiles: a private copy of a place ends where it was cut out (OSRS, recordings
 * 1723 and 1843; films of 2006, w7uLKC_rYfc). It has as many floors as were cut, from the ground up: what stands above them, a roof say, is not
 * there. Its walls and objects are the world's, so nothing is raised for it. A bridge may be in it with its two lowest floors: they come unturned,
 * and the client lowers a bridge by the level above it (Landscape.java, constructMapRegionObjects).
 */
export const cutOut = (within: { x: number; y: number; w: number; h: number }, floors: number): MapOfPieces => ({
    pieceAt: ({ x, y, level }) =>
        level < floors && x >= within.x && y >= within.y && x < within.x + within.w && y < within.y + within.h
            ? { from: { x, y, level }, turn: 0 }
            : null,
});

/**
 * One floor of the world's own map where it stands, and nothing above or below it: where a map square has a place of its own on each of its floors, whoever
 * looks down on one would have the others in between.
 */
export const oneFloor = (within: { x: number; y: number; w: number; h: number }, floor: number): MapOfPieces => {
    const { pieceAt } = cutOut(within, floor + 1);
    return { pieceAt: tile => (tile.level === floor ? pieceAt(tile) : null) };
};

const turnsOf = (turn: number): number => turn & 3;

/** Where a tile of a piece, 0 to 7 each way, comes to lie once the piece is turned. */
export const turnedTile = (x: number, y: number, turn: number): { x: number; y: number } => {
    switch (turnsOf(turn)) {
        case 1:
            return { x: y, y: 7 - x };
        case 2:
            return { x: 7 - x, y: 7 - y };
        case 3:
            return { x: 7 - y, y: x };
        default:
            return { x, y };
    }
};

/** Where the south-west tile of an object comes to lie: its sides are those of its definition, which its own turn swaps. */
export const turnedObject = (
    { x, y, orientation }: { x: number; y: number; orientation: number },
    size: { x: number; y: number },
    turn: number,
): { x: number; y: number; orientation: number } => {
    const [width, depth] = orientation & 1 ? [size.y, size.x] : [size.x, size.y];
    const turned = turnsOf(orientation + turn);
    switch (turnsOf(turn)) {
        case 1:
            return { x: y, y: 8 - x - width, orientation: turned };
        case 2:
            return { x: 8 - x - width, y: 8 - y - depth, orientation: turned };
        case 3:
            return { x: 8 - y - depth, y: x, orientation: turned };
        default:
            return { x, y, orientation: turned };
    }
};

/** The objects of each map square a piece was copied from, by the corner and level of the piece they stand on. */
const byPiece = new WeakMap<LandscapeObject[], Map<string, LandscapeObject[]>>();

/** What stands on a piece of the game's map, as the map has it, whatever has become of it in the world. */
const objectsOf = (x: number, y: number, level: number): LandscapeObject[] => {
    // Has the square loaded
    activeWorld.chunkManager.getTile(new Position(x, y, level));
    const objects = activeWorld.chunkManager.regionMap.get(`${x >> 6},${y >> 6}`)?.objects ?? [];
    let pieces = byPiece.get(objects);
    if (!pieces) {
        pieces = new Map();
        for (const object of objects) {
            const key = `${object.x & ~7},${object.y & ~7},${object.level}`;
            pieces.set(key, [...(pieces.get(key) ?? []), object]);
        }
        byPiece.set(objects, pieces);
    }
    return pieces.get(`${x},${y},${level}`) ?? [];
};

const keyOf = (objectId: number, { x, y, level }: { x: number; y: number; level: number }): string => `${objectId}@${x},${y},${level}`;

export class ComposedMap implements MapOfPieces {
    private readonly objects = new Map<string, LandscapeObject>();

    /**
     * @param at The south-west tile of the map in the world, on a piece's corner: where the world itself has nothing ({@link raise} sees to that).
     * @param pieces The pieces by level, then west to east, then south to north; null is nothing, and nobody walks there.
     */
    public constructor(
        public readonly at: { x: number; y: number },
        private readonly pieces: (MapPiece | null)[][][],
    ) {
        if (at.x % PIECE !== 0 || at.y % PIECE !== 0) {
            throw new Error(`A composed map begins on a piece's corner, not at ${at.x},${at.y}.`);
        }
    }

    public get width(): number {
        return Math.max(...this.pieces.map(level => level.length));
    }

    public get depth(): number {
        return Math.max(...this.pieces.flatMap(level => level.map(column => column.length)));
    }

    public covers({ x, y }: { x: number; y: number }): boolean {
        return x >= this.at.x && y >= this.at.y && x < this.at.x + this.width * PIECE && y < this.at.y + this.depth * PIECE;
    }

    /** The south-west corner of each of its places on a level, those without a piece too. */
    public cornersOn(level: number): Position[] {
        return Array.from({ length: this.width }, (_, x) =>
            Array.from({ length: this.depth }, (_, y) => new Position(this.at.x + x * PIECE, this.at.y + y * PIECE, level)),
        ).flat();
    }

    /** The piece a tile of the world lies on. */
    public pieceAt({ x, y, level }: { x: number; y: number; level: number }): MapPiece | null {
        return this.pieces[level]?.[(x - this.at.x) >> 3]?.[(y - this.at.y) >> 3] ?? null;
    }

    /** The object of a piece that lies on this tile of the world, as it is turned there. */
    public objectAt(objectId: number, position: { x: number; y: number; level: number }): LandscapeObject | null {
        return this.objects.get(keyOf(objectId, position)) ?? null;
    }

    /** All its objects, each where it stands in the world. */
    public get allObjects(): LandscapeObject[] {
        return [...this.objects.values()];
    }

    /** Puts its walls, its objects and its floor into an instance's collision. What has no piece is shut. */
    public raise(instance: WorldInstance): void {
        this.refuseTheWorldsGround();
        this.objects.clear();
        const each = (visit: (corner: Position, piece: MapPiece | null) => void): void => {
            for (let level = 0; level < LEVELS; level++) {
                for (let x = 0; x < this.width; x++) {
                    for (let y = 0; y < this.depth; y++) {
                        const corner = new Position(this.at.x + x * PIECE, this.at.y + y * PIECE, level);
                        visit(corner, this.pieceAt(corner));
                    }
                }
            }
        };
        // The whole ground first: a wall also marks the tile on its other side, which may be the next piece's
        each((corner, piece) => {
            const floor = instance.getInstancedChunk(corner).collisionMap;
            const { x: fromX, y: fromY } = piece ? this.cornerOf(piece) : { x: 0, y: 0 };
            for (let x = 0; x < PIECE; x++) {
                for (let y = 0; y < PIECE; y++) {
                    const tile = turnedTile(x, y, piece?.turn ?? 0);
                    const shut =
                        !piece ||
                        piece.shut ||
                        activeWorld.chunkManager.getTile(new Position(fromX + x, fromY + y, piece.from.level)).blocked;
                    floor.adjacency[tile.x][tile.y] = 0;
                    if (shut) {
                        floor.markBlocked(corner.x + tile.x, corner.y + tile.y, true);
                    }
                }
            }
        });
        each((corner, piece) => {
            if (!piece) {
                return;
            }
            const from = this.cornerOf(piece);
            for (const original of objectsOf(from.x, from.y, piece.from.level)) {
                const { sizeX = 1, sizeY = 1 } = findObject(original.objectId)?.rendering ?? {};
                const turned = turnedObject(
                    { x: original.x - from.x, y: original.y - from.y, orientation: original.orientation },
                    { x: sizeX || 1, y: sizeY || 1 },
                    piece.turn,
                );
                const object: LandscapeObject = {
                    ...original,
                    x: corner.x + turned.x,
                    y: corner.y + turned.y,
                    level: corner.level,
                    orientation: turned.orientation,
                };
                this.objects.set(keyOf(object.objectId, object), object);
                instance.getInstancedChunk(corner).collisionMap.markGameObject(object, true);
            }
        });
    }

    /** Walking reads the world's own floor as well as the instance's: a map laid over some of it would have both. */
    private refuseTheWorldsGround(): void {
        const SQUARE = 64;
        for (let x = this.at.x; x < this.at.x + this.width * PIECE; x += PIECE) {
            for (let y = this.at.y; y < this.at.y + this.depth * PIECE; y += PIECE) {
                // Has the square loaded, if there is one
                activeWorld.chunkManager.getTile(new Position(x, y, 0));
                if (activeWorld.chunkManager.regionMap.get(`${Math.floor(x / SQUARE)},${Math.floor(y / SQUARE)}`)?.mapFile) {
                    throw new Error(`A composed map stands where the world has nothing, and it has something at ${x},${y}.`);
                }
            }
        }
    }

    private cornerOf({ from }: MapPiece): { x: number; y: number } {
        return { x: from.x & ~7, y: from.y & ~7 };
    }
}
