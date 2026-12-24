import type { WorldInstance } from '@engine/world/instances';
import type { LandscapeObject } from '@runejs/filestore';
import { filestore } from '@server/game/game-server';
import { type Tile, island, tilesApart } from './data';

/**
 * The fort's gates and the barricades before it, by Jagex's names for them (pest_wall_gate_... and pest_barricade_...): each blow takes one a
 * stage down, a gate from whole by two stages of damage to nothing, a barricade by one (recorded, OSRS: a gate's stages four ticks apart).
 */
const GATE_LEFT = { closed: [14233, 14237, 14241, 14245], open: [14234, 14238, 14242, 14246] };
const GATE_RIGHT = { closed: [14235, 14239, 14243, 14247], open: [14236, 14240, 14244, 14248] };
const BARRICADES = [
    [14224, 14227, 14230],
    [14225, 14228, 14231],
    [14226, 14229, 14232],
];

/** Object shapes: a wall, and a ground decoration, which what is destroyed lies there as. */
const WALL = 0;
const FLOOR = 22;

/** Where an open leaf stands, and how it is turned, by the way the shut one faces. */
const OUTWARDS = [
    [-1, 0],
    [0, 1],
    [1, 0],
    [0, -1],
];

interface Piece {
    /** As the map has it. */
    original: LandscapeObject;
    /** As it stands now. */
    now: LandscapeObject;
    stages: number[];
    stage: number;
    gate?: { left: boolean; open: boolean };
}

export const GATE_IDS = [GATE_LEFT, GATE_RIGHT].flatMap(({ closed, open }) => [...closed, ...open]);
export const REPAIRABLE_IDS = [
    ...BARRICADES.flatMap(([, ...hurt]) => hurt),
    ...[GATE_LEFT, GATE_RIGHT].flatMap(({ closed, open }) => [...closed.slice(1), ...open.slice(1)]),
];

const pieceOf = (object: LandscapeObject): Piece | undefined => {
    const barricade = BARRICADES.find(stages => stages.includes(object.objectId));
    if (barricade) {
        return { original: object, now: object, stages: barricade, stage: barricade.indexOf(object.objectId) };
    }
    const left = GATE_LEFT.closed[0] === object.objectId;
    if (left || GATE_RIGHT.closed[0] === object.objectId) {
        return { original: object, now: object, stages: (left ? GATE_LEFT : GATE_RIGHT).closed, stage: 0, gate: { left, open: false } };
    }
    return undefined;
};

const onTheIsland = (): LandscapeObject[] => filestore.regionStore.getLandscapeFile(island.x >> 6, island.y >> 6)!.landscapeObjects;

/** One game's defences, in its own copy of the island. */
export class Defences {
    private readonly pieces: Piece[];

    public constructor(
        private readonly instance: WorldInstance,
        objects: LandscapeObject[] = onTheIsland(),
    ) {
        this.pieces = objects.flatMap(object => pieceOf(object) ?? []);
    }

    /** What still stands and can be torn down, nearest first. */
    public standing(from: Tile): Tile[] {
        return this.pieces
            .filter(({ stage, stages }) => stage < stages.length - 1)
            .map(({ now }) => ({ x: now.x, y: now.y }))
            .sort((one, other) => tilesApart(from, one) - tilesApart(from, other));
    }

    /** Takes what stands on or beside the tile down a stage; whether there was anything. */
    public strike(tile: Tile, reach = 0): boolean {
        const hit = this.pieces.filter(({ now, stage, stages }) => tilesApart(now, tile) <= reach && stage < stages.length - 1);
        hit.forEach(piece => this.change(piece, piece.stage + 1));
        return hit.length > 0;
    }

    /** Mends the piece there a stage; whether it wanted mending. */
    public repair({ x, y, objectId }: LandscapeObject): boolean {
        const piece = this.pieces.find(({ now }) => now.x === x && now.y === y && now.objectId === objectId);
        if (!piece || piece.stage === 0) {
            return false;
        }
        this.change(piece, piece.stage - 1);
        return true;
    }

    /** Opens or shuts both leaves of the gate clicked. One of them destroyed keeps the other from moving. */
    public swing({ x, y }: Tile): boolean {
        const clicked = this.pieces.find(({ now, gate }) => gate && now.x === x && now.y === y);
        const leaves = this.pieces.filter(({ gate, original }) => gate && clicked && tilesApart(original, clicked.original) <= 1);
        if (leaves.length === 0 || leaves.some(({ stage, stages }) => stage === stages.length - 1)) {
            return false;
        }
        const open = !clicked!.gate!.open;
        for (const leaf of leaves) {
            leaf.gate!.open = open;
            this.change(leaf, leaf.stage);
        }
        return true;
    }

    private change(piece: Piece, stage: number): void {
        piece.stage = stage;
        const { original, gate } = piece;
        const destroyed = stage === piece.stages.length - 1;
        const next: LandscapeObject = { ...original, objectId: piece.stages[stage], type: destroyed ? FLOOR : original.type };
        if (gate) {
            const kind = gate.left ? GATE_LEFT : GATE_RIGHT;
            next.objectId = (gate.open ? kind.open : kind.closed)[stage];
            next.type = destroyed ? FLOOR : WALL;
            if (gate.open) {
                const [dx, dy] = OUTWARDS[original.orientation & 3];
                next.x = original.x + dx;
                next.y = original.y + dy;
                next.orientation = (original.orientation + (gate.left ? 1 : 3)) & 3;
            }
        }
        if (piece.now === original) {
            this.instance.hideGameObject(original);
        } else {
            this.instance.despawnGameObject(piece.now);
        }
        this.instance.spawnGameObject(next);
        piece.now = next;
    }

    public isShutGate({ x, y }: Tile): boolean {
        return this.pieces.some(
            ({ now, gate, stage, stages }) => gate && !gate.open && stage < stages.length - 1 && now.x === x && now.y === y,
        );
    }

    /** Beside which tiles a piece is struck from: those next to it. */
    public static beside(piece: Tile): (x: number, y: number) => boolean {
        return (x, y) => tilesApart(piece, { x, y }) <= 1;
    }
}
