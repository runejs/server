import * as data from '../../../../data/config/farming.json';
import type { Bin } from './bins';
import type { Shed } from './shed';

/**
 * A player's farm: what grows on each patch, and how it fares as time goes by, whether they are there or not (Jagex's manual, 1875). Nothing
 * here knows of players or the client; it is given the time and the rolls.
 *
 * A stage ends when the clock comes to a multiple of the crop's minutes, moved by some minutes that are the farm's own. As it ends the
 * crop grows, and may fall ill; ill, it grows no more, and dies as its next stage ends.
 *
 * UNVERIFIED (MR-76): that clock, that a crop never falls ill in its first stage nor grown, that an ill one's stage is as long as the next slower
 * crop's, and by how much compost makes illness rarer are the OSRS wiki's; tip.it's growing times (31 October 2006) are a stage of five
 * minutes short of that clock's, which fits it.
 *
 * UNVERIFIED (MR-77): how likely allotments, hops and flowers are to fall ill, and that water halves it, are ours: Jagex says that they do
 * and that it helps, and nobody how much. The herbs' 27 in 128 is the OSRS wiki's.
 */
export type Kind = keyof typeof data.kinds;
export type Compost = 'compost' | 'supercompost';

export interface Crop {
    kind: Kind;
    seed: string;
    produce: string;
    level: number;
    planting: number;
    harvesting: number;
    /** What the patch's varbit is when it has just been planted; one more for each stage. */
    first: number;
    stages: number;
    seeds: number;
    /** Of 256, that a harvest takes no life of it, at level 1 and at 99. */
    odds?: [number, number];
    /** A flower's whole harvest. */
    amount?: number;
    /** The crops that it keeps well once it has grown. */
    protects?: string[];
}

export interface PatchPlace {
    object: string;
    varbit: number;
    kind: Kind;
    /** The place it is at. A flower keeps what grows in the same one. */
    field: string;
}

/** What is on a patch, as a save has it. */
export interface Patch {
    /** Three when it has never been tended. */
    weeds: number;
    compost?: Compost;
    crop?: string;
    stage: number;
    health?: 'ill' | 'dead';
    /** For the stage it is in. */
    watered?: true;
    /** Harvests left. */
    lives?: number;
    scarecrow?: true;
    /** When it changes next, in milliseconds; never, when unset. */
    due?: number;
}

export interface Farm {
    /** How many minutes before the clock's its stages end. */
    early: number;
    patches: Record<string, Patch>;
    bins?: Record<string, Bin>;
    /** What the leprechauns keep. */
    shed?: Shed;
}

export const crops = new Map(Object.entries(data.crops as unknown as Record<string, Crop>));
export const places = new Map((data.patches as PatchPlace[]).map(place => [place.object, place]));
export const kinds = data.kinds as Record<Kind, { called: string; minutes: number; illness: number; watered?: boolean }>;

const MINUTE = 60_000;
export const WEEDS = 3;
const WEED_MINUTES = 5;
/** Moved by less than half an hour. */
export const MOST_EARLY = 30;
/** How long stages may be, in minutes: an ill crop's is as long as the next. */
const PACES = [5, 10, 20, 40, 80, 160, 320, 640];

const WATERED = 64;
const ILL = 128;
const DEAD = 192;
/** All herbs look the same, but the ill ones by themselves: three values for each kind, and three for a dead one of any. */
const HERBS_DEAD = 169;

const ILLNESS_OF = 128;
const ILLNESS_LEFT: Record<Compost, number> = { compost: 0.5, supercompost: 0.2 };
const ILLNESS_LEFT_WATERED = 0.5;

const LIVES = 3;
const MORE_LIVES: Record<Compost, number> = { compost: 1, supercompost: 2 };

export const newFarm = (roll: () => number): Farm => ({ early: Math.floor(roll() * MOST_EARLY), patches: {} });

export const patchOf = (farm: Farm, object: string): Patch => {
    farm.patches[object] ??= { weeds: WEEDS, stage: 0 };
    return farm.patches[object];
};

export const cropOn = ({ crop }: Patch): Crop | undefined => (crop === undefined ? undefined : crops.get(crop));

export const isGrown = (patch: Patch): boolean => patch.stage === cropOn(patch)?.stages;

/** When the stage ends that a patch is in at a time. */
export const stageEnds = ({ early }: Farm, at: number, minutes: number): number => {
    const length = minutes * MINUTE;
    const moved = early * MINUTE;
    return (Math.floor((at + moved) / length) + 1) * length - moved;
};

/** An empty patch, clear of weeds until the next ones come. */
export const clear = (farm: Farm, object: string, now: number): void => {
    farm.patches[object] = { weeds: 0, stage: 0, due: stageEnds(farm, now, WEED_MINUTES) };
};

export const plant = (farm: Farm, object: string, crop: string, now: number): void => {
    const patch = patchOf(farm, object);
    Object.assign(patch, { crop, stage: 0, due: stageEnds(farm, now, kinds[crops.get(crop)!.kind].minutes) });
};

export const putScarecrow = (farm: Farm, object: string): void => {
    const patch = patchOf(farm, object);
    patch.scarecrow = true;
};

/** The crop is well again, and grows on from where it was. */
export const cure = (farm: Farm, object: string, now: number): void => {
    const patch = patchOf(farm, object);
    delete patch.health;
    patch.due = stageEnds(farm, now, kinds[cropOn(patch)!.kind].minutes);
};

/** Of 128, that a crop falls ill as a stage ends. */
export const illnessOf = ({ kind }: Crop, { compost, watered }: Pick<Patch, 'compost' | 'watered'>): number => {
    let rolls = kinds[kind].illness - 1;
    if (watered) {
        rolls = Math.floor(rolls * ILLNESS_LEFT_WATERED);
    }
    return Math.floor(rolls * (compost ? ILLNESS_LEFT[compost] : 1)) + 1;
};

/** Whether something beside it keeps the crop well: a grown flower that is, or a scarecrow. */
export const isKeptWell = (farm: Farm, object: string): boolean => {
    const { kind, field } = places.get(object)!;
    const { crop } = patchOf(farm, object);
    if (kind !== 'allotment' || crop === undefined) {
        return false;
    }
    return [...places.values()].some(beside => {
        const flower = farm.patches[beside.object];
        if (beside.kind !== 'flower' || beside.field !== field || !flower) {
            return false;
        }
        const keeps = flower.scarecrow ? data.scarecrow.protects : isGrown(flower) && !flower.health ? cropOn(flower)?.protects : undefined;
        return keeps?.includes(crop) ?? false;
    });
};

/** What the end of a stage does to one patch. */
const stagePasses = (farm: Farm, object: string, patch: Patch, at: number, roll: () => number): void => {
    const crop = cropOn(patch);
    delete patch.due;
    if (!crop) {
        patch.weeds++;
        if (patch.weeds < WEEDS) {
            patch.due = stageEnds(farm, at, WEED_MINUTES);
        }
        return;
    }
    if (patch.health === 'ill') {
        patch.health = 'dead';
        return;
    }
    const { minutes } = kinds[crop.kind];
    const illness = illnessOf(crop, patch);
    patch.stage++;
    delete patch.watered;
    if (isGrown(patch)) {
        patch.lives = crop.amount === undefined ? LIVES + (patch.compost ? MORE_LIVES[patch.compost] : 0) : 1;
        return;
    }
    if (!isKeptWell(farm, object) && roll() * ILLNESS_OF < illness) {
        patch.health = 'ill';
        patch.due = stageEnds(farm, at, PACES.find(pace => pace > minutes) ?? minutes);
        return;
    }
    patch.due = stageEnds(farm, at, minutes);
};

/** Lets time pass, a stage after another over all patches, for a flower may have grown just in time. The patches that changed. */
export const passTime = (farm: Farm, now: number, roll: () => number): Set<string> => {
    const changed = new Set<string>();
    for (;;) {
        const [next] = Object.entries(farm.patches)
            .filter(([object, { due }]) => due !== undefined && due <= now && places.has(object))
            .sort(([, a], [, b]) => a.due! - b.due!);
        if (!next) {
            return changed;
        }
        const [object, patch] = next;
        stagePasses(farm, object, patch, patch.due!, roll);
        changed.add(object);
    }
};

/** All that is due comes so many minutes sooner. */
export const hasten = (farm: Farm, minutes: number): void => {
    for (const patch of Object.values(farm.patches)) {
        if (patch.due !== undefined) {
            patch.due -= minutes * MINUTE;
        }
    }
    for (const bin of Object.values(farm.bins ?? {})) {
        if (bin.rotsUntil !== undefined) {
            bin.rotsUntil -= minutes * MINUTE;
        }
    }
};

const herbs = [...crops].filter(([, { kind }]) => kind === 'herb').map(([name]) => name);

/** The value of the patch's varbit, by which the client draws it. */
export const looksOf = (patch: Patch): number => {
    const crop = cropOn(patch);
    if (!crop) {
        return patch.scarecrow ? data.scarecrow.value - patch.weeds : WEEDS - patch.weeds;
    }
    if (patch.health && crop.kind === 'herb') {
        return patch.stage + (patch.health === 'dead' ? HERBS_DEAD : ILL - 1 + 3 * herbs.indexOf(patch.crop!));
    }
    const grown = crop.first + patch.stage;
    if (patch.health) {
        return grown + (patch.health === 'dead' ? DEAD : ILL);
    }
    return patch.watered ? grown + WATERED : grown;
};
