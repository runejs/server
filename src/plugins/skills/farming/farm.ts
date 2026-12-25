import type { Brewery } from '@plugins/skills/brewing/brewery';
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
 *
 * UNVERIFIED (MR-93): that goutweed asks for no quest. Jagex's manual (1883, 16 July 2006; 1987, 9 December 2006) has its level and
 * experience and names none; the OSRS wiki asks for Eadgar's Ruse.
 */
export type Kind = keyof typeof data.kinds;
export type Compost = 'compost' | 'supercompost';

export interface Crop {
    kind: Kind;
    seed: string;
    /** What is picked of it, and what each teaches. A tree has its logs from woodcutting. */
    produce?: string;
    level: number;
    planting: number;
    harvesting?: number;
    /** What is learned when it is found in perfect health, once it has grown. */
    checking?: number;
    /** What the patch's varbit is when it has just been planted; one more for each stage. */
    first: number;
    stages: number;
    seeds: number;
    /** Of 256, that a harvest takes no life of it, at level 1 and at 99. */
    odds?: [number, number];
    /** A flower's whole harvest. */
    amount?: number;
    /** So many are picked of it, one after another, and then it is gone. */
    picks?: number;
    /** The crops that it keeps well once it has grown. */
    protects?: string[];
    /** What it bears, over and over, one more in so many minutes. */
    bears?: Regrowth;
    /** What secateurs cut of it. */
    cuts?: Regrowth & { item: string };
    /** Its values, where they are not the usual ones: grown, not yet checked, felled, and ill and dead in its second stage. */
    grown?: number;
    check?: number;
    stump?: number;
    ill?: number;
    dead?: number;
    /** Where it is not its kind's. */
    illness?: number;
    /** What it comes from, where that is not a seed put into the ground: a pot sown, watered, and grown. */
    pot?: { sown: string; watered: string; sapling: string; called?: string };
    /** What is dug up with its stump. */
    roots?: string;
    /** What it is felled for. */
    logs?: string;
}

export interface Regrowth {
    holds: number;
    minutes: number;
}

/** What is wanted for looking after a crop, and how it is said. */
export interface Charge {
    items: Record<string, number>;
    called: string;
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
    /** Found in perfect health. */
    checked?: true;
    /** What it bears now, and the branches it has to cut. */
    fruit?: number;
    branches?: number;
    stump?: true;
    scarecrow?: true;
    /** A gardener is paid to look after it: it can't fall ill. */
    paid?: true;
    /** When it changes next, in milliseconds; never, when unset. */
    due?: number;
}

export interface Farm {
    /** How many minutes before the clock's its stages end. */
    early: number;
    patches: Record<string, Patch>;
    bins?: Record<string, Bin>;
    /** Their fermenting vats and barrels, which go by the same clock. */
    breweries?: Record<string, Brewery>;
    /** The patch the player's amulet of nature is attuned to. */
    attuned?: string;
    /** What the leprechauns keep. */
    shed?: Shed;
    /** When the seedlings that have been watered are saplings. */
    pots?: number;
}

export const crops = new Map(Object.entries(data.crops as unknown as Record<string, Crop>));
export const places = new Map((data.patches as PatchPlace[]).map(place => [place.object, place]));
export const charges = new Map(Object.entries(data.charges as unknown as Record<string, Charge>));
export const kinds = data.kinds as Record<Kind, { called: string; minutes: number; illness: number; watered?: boolean; pruned?: boolean }>;

const MINUTE = 60_000;
export const WEEDS = 3;
/** A weed's stage, and a seedling's. */
export const WEED_MINUTES = 5;
/** Moved by less than half an hour. */
export const MOST_EARLY = 30;
/** How long stages may be, in minutes: an ill crop's is as long as the next. */
const PACES = [5, 10, 20, 40, 80, 160, 320, 640];

const WATERED = 64;
const ILL = 128;
const DEAD = 192;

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
export const illnessOf = ({ kind, illness }: Crop, { compost, watered }: Pick<Patch, 'compost' | 'watered'>): number => {
    let rolls = (illness ?? kinds[kind].illness) - 1;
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

/** Has what was picked or cut of it grow again, from now. */
export const growsAgain = (farm: Farm, object: string, now: number): void => {
    const patch = patchOf(farm, object);
    const crop = cropOn(patch)!;
    const waits = [
        { of: crop.bears, has: patch.fruit },
        { of: crop.cuts, has: patch.branches },
    ].find(({ of, has }) => of && has !== undefined && has < of.holds);
    if (waits && !patch.stump) {
        patch.due ??= stageEnds(farm, now, waits.of!.minutes);
    }
};

/** Felled: a stump, until so many milliseconds on, or for good. */
export const fell = (farm: Farm, object: string, standsAgain: number | undefined): void => {
    const patch = patchOf(farm, object);
    patch.stump = true;
    delete patch.fruit;
    if (standsAgain === undefined) {
        delete patch.due;
    } else {
        patch.due = standsAgain;
    }
};

const regrows = (farm: Farm, object: string, patch: Patch, at: number): void => {
    const { bears, cuts } = cropOn(patch)!;
    if (patch.stump) {
        delete patch.stump;
    } else {
        if (bears && patch.fruit !== undefined) {
            patch.fruit = Math.min(patch.fruit + 1, bears.holds);
        }
        if (cuts && patch.branches !== undefined) {
            patch.branches = Math.min(patch.branches + 1, cuts.holds);
        }
    }
    growsAgain(farm, object, at);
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
    if (isGrown(patch)) {
        regrows(farm, object, patch, at);
        return;
    }
    const { minutes } = kinds[crop.kind];
    const illness = illnessOf(crop, patch);
    patch.stage++;
    delete patch.watered;
    if (isGrown(patch)) {
        if (crop.bears) {
            patch.fruit = crop.bears.holds;
        } else if (crop.produce) {
            patch.lives = crop.picks ?? (crop.odds ? LIVES + (patch.compost ? MORE_LIVES[patch.compost] : 0) : 1);
        }
        if (crop.cuts) {
            patch.branches = crop.cuts.holds;
        }
        return;
    }
    if (!patch.paid && !isKeptWell(farm, object) && roll() * ILLNESS_OF < illness) {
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
    if (farm.pots !== undefined) {
        farm.pots -= minutes * MINUTE;
    }
    for (const bin of Object.values(farm.bins ?? {})) {
        if (bin.rotsUntil !== undefined) {
            bin.rotsUntil -= minutes * MINUTE;
        }
    }
    for (const { vat } of Object.values(farm.breweries ?? {})) {
        if (vat?.due !== undefined) {
            vat.due -= minutes * MINUTE;
        }
    }
};

/** The value of the patch's varbit, by which the client draws it. */
export const looksOf = (patch: Patch): number => {
    const crop = cropOn(patch);
    if (!crop) {
        return patch.scarecrow ? data.scarecrow.value - patch.weeds : WEEDS - patch.weeds;
    }
    const { first, stages, grown = first + stages, check, stump, picks, ill = first + 1 + ILL, dead = first + 1 + DEAD } = crop;
    if (patch.health) {
        return (patch.health === 'dead' ? dead : ill) + patch.stage - 1;
    }
    if (!isGrown(patch)) {
        return first + patch.stage + (patch.watered ? WATERED : 0);
    }
    if (patch.stump && stump !== undefined) {
        return stump;
    }
    if (check !== undefined && !patch.checked) {
        return check;
    }
    return grown + (patch.fruit ?? 0) + (picks === undefined ? 0 : picks - (patch.lives ?? picks));
};
