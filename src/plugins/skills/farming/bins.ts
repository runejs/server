import * as data from '../../../../data/config/farming.json';
import type { Farm } from './farm';

/**
 * A compost bin: fifteen things go in, the lid is shut while they rot, and fifteen buckets come out. Nothing but what makes supercompost
 * makes it, tomatoes and nothing else rot into rotten tomatoes, and all else is compost (Jagex's manual, 1875, 2 November 2006).
 *
 * UNVERIFIED (MR-79): that it rots for 40 to 50 minutes is tip.it's (31 October 2006); that each bin's time is a roll between the two is
 * ours.
 */
export type Contents = 'compost' | 'supercompost' | 'tomatoes';

export interface Bin {
    contents: Contents;
    /** What has gone in, or is left to be taken out. */
    amount: number;
    /** Since when it is shut, and until when it rots. */
    rotsUntil?: number;
    /** It has rotted and been opened. */
    isOpened?: true;
}

export const BIN_HOLDS = 15;
export const bins = new Map(data.bins.map(({ object, varbit }) => [object, varbit]));

const TOMATO = 'rs:tomato';
const MINUTE = 60_000;
const ROTS_FOR = { least: 40, most: 50 };

const makes = (item: string): Contents | undefined => {
    if (item === TOMATO) {
        return 'tomatoes';
    }
    if (data.rots.supercompost.includes(item)) {
        return 'supercompost';
    }
    return data.rots.compost.includes(item) ? 'compost' : undefined;
};
/** Whether it makes supercompost, with others of its kind. */
export const isForSupercompost = (item: string): boolean => makes(item) === 'supercompost';
export const ROTS = [...data.rots.compost, ...data.rots.supercompost];

export const binOf = (farm: Farm, object: string): Bin | undefined => farm.bins?.[object];

const setBin = (farm: Farm, object: string, bin: Bin): void => {
    farm.bins ??= {};
    farm.bins[object] = bin;
};

/** Whether it takes anything more. */
export const takesMore = (bin: Bin | undefined): boolean =>
    !bin || (!bin.isOpened && bin.rotsUntil === undefined && bin.amount < BIN_HOLDS);

export const putInto = (farm: Farm, object: string, item: string): void => {
    const into = makes(item)!;
    const bin = binOf(farm, object);
    setBin(farm, object, { contents: !bin || bin.contents === into ? into : 'compost', amount: (bin?.amount ?? 0) + 1 });
};

export const shut = (farm: Farm, object: string, now: number, roll: () => number): void => {
    const minutes = ROTS_FOR.least + roll() * (ROTS_FOR.most - ROTS_FOR.least);
    setBin(farm, object, { ...binOf(farm, object)!, rotsUntil: now + Math.round(minutes * MINUTE) });
};

export const hasRotted = ({ rotsUntil }: Bin, now: number): boolean => rotsUntil !== undefined && rotsUntil <= now;

export const open = (farm: Farm, object: string): void => {
    const { contents, amount } = binOf(farm, object)!;
    setBin(farm, object, { contents, amount, isOpened: true });
};

export const takeOut = (farm: Farm, object: string): void => {
    const bin = binOf(farm, object)!;
    bin.amount--;
    if (bin.amount === 0) {
        delete farm.bins![object];
    }
};

/** By what is in it, where its values begin: empty, one to fifteen in it, one to fifteen rotted, and shut. */
const LOOKS: Record<Contents, { from: number; shut: number }> = {
    compost: { from: 0, shut: 31 },
    supercompost: { from: 32, shut: 95 },
    tomatoes: { from: 128, shut: 159 },
};

/** The value of the bin's varbit. */
export const looksOfBin = (bin: Bin | undefined): number => {
    if (!bin) {
        return 0;
    }
    const { from, shut: whenShut } = LOOKS[bin.contents];
    if (bin.rotsUntil !== undefined) {
        return whenShut;
    }
    return from + bin.amount + (bin.isOpened ? BIN_HOLDS : 0);
};
