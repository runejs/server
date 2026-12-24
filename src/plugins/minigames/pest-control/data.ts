import { Position } from '@engine/world/position';
import * as data from '../../../../data/config/pest-control.json';

export interface Tile {
    x: number;
    y: number;
}

export interface PortalData {
    /** The side of the island it stands on. */
    name: string;
    npc: string;
    at: Tile;
    /** Where its creatures come out, from its south-west tile. */
    spawns: number[][];
    /** The animation it closes with: each side's portal is turned its own way. */
    death: number;
}

export type CreatureKind = 'brawler' | 'defiler' | 'ravager' | 'shifter' | 'spinner' | 'splatter' | 'torcher';

export const { lander, island, landing, squire, knight, gates, towers } = data;
export const PORTALS: readonly PortalData[] = data.portals;
/** Each kind's five strengths, one look or two for each. */
export const CREATURES = data.creatures as Record<CreatureKind, { weight: number; npcs: (string | string[])[] }>;

export const at = ({ x, y }: Tile): Position => new Position(x, y);
export const tilesApart = (one: Tile, other: Tile): number => Math.max(Math.abs(one.x - other.x), Math.abs(one.y - other.y));
export const inBox = ({ x, y }: Tile, box: { x: number; y: number; w: number; h: number }): boolean =>
    x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h;

const KIND_OF = new Map<string, CreatureKind>(
    (Object.keys(CREATURES) as CreatureKind[]).flatMap(kind => CREATURES[kind].npcs.flat().map(npc => [npc, kind] as const)),
);
export const kindOf = (npcKey: string): CreatureKind | undefined => KIND_OF.get(npcKey);
export const CREATURE_NPCS = [...KIND_OF.keys()];
