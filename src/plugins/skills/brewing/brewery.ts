import { type Farm, stageEnds } from '@plugins/skills/farming/farm';
import * as data from '../../../../data/config/brewing.json';

/**
 * A player's fermenting vats and the barrels beside them, which work by the clock of their farm, whether they are there or not. Nothing here
 * knows of players or the client; it is given the time and the rolls.
 *
 * Water and malt, or four buckets of apple mush for cider, then what gives the ale its name, then yeast; then it brews. 'The stuff', put in
 * after the malt, gives "a 50% chance of brewing a mature ale", but not of cider (Jagex's manual, 1850, 2 November 2006). What the varbits say of each step is the 435 cache's, read by Lost City 377's names (vat_barley, barrel_unfinished_ale...).
 *
 * UNVERIFIED (MR-88): that it brews for three stages of 640 minutes, the first look for the first of them, and that 16 of 128 go bad and 6 are
 * mature: the OSRS wiki's. Jagex: "several days", and "completely random". A brew followed on film would settle it.
 */
export type Step = 'water' | 'malt' | 'hops' | 'brewing' | 'done' | 'bad';

export interface Vat {
    step: Step;
    /** Its number among the brews, once that is known. */
    brew?: number;
    /** Stages behind it since the yeast. */
    stages?: number;
    mature?: true;
    /** 'The stuff' went in after the malt. */
    hasStuff?: true;
    due?: number;
}

export interface Barrel {
    holds: 'ale' | 'bad' | 'unfinished';
    brew: number;
    mature?: true;
    /** Glasses left. */
    left: number;
}

/** What a farm has of breweries, by the vat's object. */
export interface Brewery {
    vat?: Vat;
    barrel?: Barrel;
}

export const { brews } = data;
export const breweries = data.breweries;
export const CIDER = brews.findIndex(({ called }) => called === 'cider');
export const BARREL_HOLDS = 8;

const STAGE_MINUTES = 640;
const STAGES = 3;
const ROLLS_OF = 128;
const BAD = 16;
const MATURE = 6;
const MATURE_WITH_STUFF = ROLLS_OF / 2;

export const breweryAt = (farm: Farm, vat: string): Brewery => {
    farm.breweries ??= {};
    farm.breweries[vat] ??= {};
    return farm.breweries[vat];
};

/** The yeast is in. */
export const ferments = (farm: Farm, vat: string, now: number): void => {
    const brewery = breweryAt(farm, vat);
    brewery.vat = { ...brewery.vat!, step: 'brewing', stages: 0, due: stageEnds(farm, now, STAGE_MINUTES) };
};

const stagePasses = (farm: Farm, vat: Vat, at: number, roll: () => number): void => {
    vat.stages!++;
    if (vat.stages! < STAGES) {
        vat.due = stageEnds(farm, at, STAGE_MINUTES);
        return;
    }
    delete vat.due;
    delete vat.stages;
    const rolled = Math.floor(roll() * ROLLS_OF);
    vat.step = rolled < BAD ? 'bad' : 'done';
    if (rolled >= ROLLS_OF - (vat.hasStuff ? MATURE_WITH_STUFF : MATURE)) {
        vat.mature = true;
    }
    delete vat.hasStuff;
};

/** Lets time pass. The vats that changed. */
export const brewsOn = (farm: Farm, now: number, roll: () => number): string[] =>
    Object.entries(farm.breweries ?? {}).flatMap(([object, { vat }]) => {
        const before = vat?.due;
        while (vat?.due !== undefined && vat.due <= now) {
            stagePasses(farm, vat, vat.due, roll);
        }
        return vat?.due === before ? [] : [object];
    });

/** The valve is turned: what is in the vat runs into the barrel, whatever it is by now. */
export const runsOut = (farm: Farm, object: string): Barrel => {
    const brewery = breweryAt(farm, object);
    const { step, brew = 0, mature } = brewery.vat!;
    delete brewery.vat;
    const holds = step === 'done' ? 'ale' : step === 'bad' ? 'bad' : 'unfinished';
    brewery.barrel = { holds, brew, mature, left: BARREL_HOLDS };
    return brewery.barrel;
};

/** So many glasses are drawn. */
export const draws = (farm: Farm, object: string, glasses: number): void => {
    const brewery = breweryAt(farm, object);
    brewery.barrel!.left -= glasses;
    if (brewery.barrel!.left <= 0) {
        delete brewery.barrel;
    }
};

const LOOKS_OF_A_BREW = 5;
const FIRST_BREW = 4;
const VAT_BAD = { ale: 64, cider: 65 };

/** The value of the vat's varbit. */
export const looksOfVat = (vat: Vat | undefined): number => {
    if (!vat) {
        return 0;
    }
    const { step, brew = 0, stages = 0, mature } = vat;
    if (step === 'water' || step === 'malt') {
        return step === 'water' ? 1 : 2;
    }
    if (step === 'bad') {
        return brew === CIDER ? VAT_BAD.cider : VAT_BAD.ale;
    }
    const first = FIRST_BREW + brew * (LOOKS_OF_A_BREW + 1);
    return first + (step === 'hops' ? 0 : step === 'brewing' ? stages : mature ? 4 : 3);
};

const BARREL_MATURE = 128;
/** The value of the barrel's varbit. */
export const looksOfBarrel = (barrel: Barrel | undefined): number => {
    if (!barrel) {
        return 0;
    }
    const { holds, brew, mature, left } = barrel;
    if (holds === 'unfinished') {
        return 4;
    }
    if (holds === 'bad') {
        return brew === CIDER ? 2 : 1;
    }
    return (brew + 1) * BARREL_HOLDS + left - 1 + (mature ? BARREL_MATURE : 0);
};
