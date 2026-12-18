/**
 * Whether a 2004scape NPC id is the same NPC in the 435 cache. Ids were mostly appended between 2004 and 2006, but
 * not only: some were given to other NPCs, some renamed, some became an NPC that shows one of several by a varbit.
 */
export type IdClass =
    /** The same name and models. */
    | 'same'
    /** The same name, other models: the NPC's look remade by 2006 (the 435 definition governs it). */
    | 'remodelled'
    /** Another name, the same models: the NPC renamed (Jakut → Jukat). */
    | 'renamed'
    /** No name in 435: an NPC shown as one of several by a varbit (quest state). Not imported. */
    | 'unnamed'
    /** Another name and other models: another NPC, or one changed past telling. Not imported. */
    | 'other';

export interface NpcLook {
    name?: string | null;
    models?: number[];
}

export const IMPORTED_CLASSES: ReadonlySet<IdClass> = new Set(['same', 'remodelled', 'renamed']);

const sameName = (a?: string | null, b?: string | null): boolean => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

const sameModels = (a: number[] = [], b: number[] = []): boolean =>
    a.length > 0 && a.length === b.length && a.every((model, i) => model === b[i]);

export const classifyId = (from2004: NpcLook, in435: NpcLook): IdClass => {
    if (sameName(from2004.name, in435.name)) {
        return sameModels(from2004.models, in435.models) ? 'same' : 'remodelled';
    }
    if (sameModels(from2004.models, in435.models)) {
        return 'renamed';
    }
    return in435.name ? 'other' : 'unnamed';
};

/**
 * NPCs placed on water on purpose, kept where the map says no one can walk: fishing spots and the birds that swim.
 * By the 435 name.
 */
export const ON_WATER: ReadonlySet<string> = new Set(['fishing spot', 'duck', 'swan', 'seagull', 'gull']);

/** Why a placement is left out, when it is. */
export type Exclusion = { reason: 'id'; idClass: IdClass } | { reason: 'unwalkable' } | { reason: 'near-hand-spawn' } | { reason: 'cast' };

/** How near, in tiles, a hand-placed spawn of the same NPC makes a placement a duplicate of it. */
export const DUPLICATE_DISTANCE = 8;
/** A type 2004scape places at most this often is one NPC (a named person), not a crowd. */
export const UNIQUE_PLACEMENTS = 2;

export interface PlacementFacts {
    idClass: IdClass;
    /** The 435 name, lower case. */
    name435: string | null;
    walkable: boolean;
    /** A hand-placed spawn of the same NPC within DUPLICATE_DISTANCE, on the same level. */
    handSpawnNear: boolean;
    /** A hand-placed spawn of the same NPC anywhere. */
    handSpawnAnywhere: boolean;
    /** How many times 2004scape places this type. */
    placementsOfType: number;
}

/** Why a placement is left out, or null when it is imported. Hand-placed spawns always win. */
export const exclusionOf = (facts: PlacementFacts): Exclusion | null => {
    if (!IMPORTED_CLASSES.has(facts.idClass)) {
        return { reason: 'id', idClass: facts.idClass };
    }
    if (facts.handSpawnNear) {
        return { reason: 'near-hand-spawn' };
    }
    if (facts.handSpawnAnywhere && facts.placementsOfType <= UNIQUE_PLACEMENTS) {
        return { reason: 'cast' };
    }
    if (!facts.walkable && !ON_WATER.has(facts.name435 ?? '')) {
        return { reason: 'unwalkable' };
    }
    return null;
};
