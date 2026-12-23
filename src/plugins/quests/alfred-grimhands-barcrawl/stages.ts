import type { Player } from '@engine/world/actor/player/player';

/**
 * Alfred Grimhand's Barcrawl, a miniquest: the barbarian guard at the Barbarian Outpost hands out a barcrawl card,
 * ten barkeepers each sell their strongest drink and sign it, and the guard takes the signed card and lets the
 * player through the outpost's gate. Lost City 377's quest_barcrawl, barbarian_outpost_guard.rs2 and the barkeepers' scripts,
 * whose lines the OSRS wiki's transcript has too; one film shows all ten bars, without its chatbox (drinks.ts).
 *
 * A miniquest in 2006: no quest points, no line in the quest tab, no journal. Lost City 377 keeps it in one varp: the
 * stage in its low bits and a bit for each bar signed. Here the stage is the quest's progress and the bars signed
 * are the quest's metadata, the card's state; the card itself is an ordinary item the player can lose.
 */
export const QUEST_ID = 'rs:alfred_grimhands_barcrawl';

export const Stage = {
    notStarted: 0,
    /** The guard handed over a card (^barcrawl_started). Its completion, ^barcrawl_complete, is `complete`. */
    started: 1,
} as const;

/** The guard at the outpost's gate (two stand there). */
export const GUARD = 'rs:barbarian_guard:384';
export const CARD = 'rs:barcrawl_card';
export const COINS = 'rs:coins';

/** The bars on the card, in Lost City 377's order (its bit indices 3-12), which the card lists them in. */
export const BARS = [
    'blueMoon',
    'blurberry',
    'deadMansChest',
    'dragonInn',
    'flyingHorse',
    'forestersArms',
    'jollyBoar',
    'karamjaSpirits',
    'risingSun',
    'rustyAnchor',
] as const;
export type BarId = (typeof BARS)[number];

/** The card's lines, as Lost City 377's scroll_barcrawl_card writes the bars' names. */
export const CARD_NAMES: Record<BarId, string> = {
    blueMoon: 'BlueMoon Inn',
    blurberry: "Blurberry's Bar",
    deadMansChest: "Dead Man's Chest",
    dragonInn: 'Dragon Inn',
    flyingHorse: 'Flying Horse Inn',
    forestersArms: 'Foresters Arms',
    jollyBoar: 'Jolly Boar Inn',
    karamjaSpirits: 'Karamja Spirits Bar',
    risingSun: 'Rising Sun Inn',
    rustyAnchor: 'Rusty Anchor Inn',
};

/** The card's state as saved: the bars that have signed it. */
export interface CardState {
    signed?: BarId[];
}

const cardOf = (player: Player): CardState => player.getQuest(QUEST_ID).metadata as CardState;

export const stageOf = (player: Player): number | 'complete' => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? 'complete' : quest.progress;
};

export const underWay = (player: Player): boolean => stageOf(player) === Stage.started;

export const signedBars = (card: CardState): BarId[] => BARS.filter(bar => card.signed?.includes(bar));

export const hasSigned = (player: Player, bar: BarId): boolean => signedBars(cardOf(player)).includes(bar);

/** Lost City 377's ~visited_all_bars. */
export const allSigned = (card: CardState): boolean => signedBars(card).length === BARS.length;

export const visitedAllBars = (player: Player): boolean => allSigned(cardOf(player));

export const sign = (player: Player, bar: BarId): void => {
    const card = cardOf(player);
    card.signed = signedBars({ signed: [...(card.signed ?? []), bar] });
};

/** A new card, unsigned: the guard's first one, or the one he gives for a lost card. */
export const blankCard = (player: Player): void => {
    cardOf(player).signed = [];
};

/**
 * Whether a barkeeper offers the barcrawl's drink: Lost City 377's `testbit(%barcrawl, ^bar_index) = ^false &
 * inv_total(inv, barcrawl_card) > 0`, for a player under way (a stray card after completion starts nothing).
 */
export const offersBarcrawl = (player: Player, bar: BarId): boolean =>
    underWay(player) && player.inventory.has(CARD) && !hasSigned(player, bar);
