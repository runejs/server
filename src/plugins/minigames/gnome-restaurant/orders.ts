import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { type Kind, customerOf, isWithinReach, ordering } from './customers';
import { menuFor } from './menu';

/**
 * A player's work for Aluft Aloft, saved with them: the order they are on or were offered, their credits towards food of their
 * own, and until when they are offered nothing of a kind they refused. The time runs on while they are away: "if you log out during
 * a delivery, the time continues" (Jagex's manual of 2006, article 2745).
 */
export interface Order {
    customer: string;
    dish: string;
    kind: Kind;
}
interface Deliveries {
    /** Gianne has told them what the work is. */
    told?: boolean;
    /** Offered, and neither taken nor refused yet: it is offered again, so that leaving the talk is no way to another. */
    offered?: Partial<Record<Kind, Order>>;
    order?: Order & { until: number };
    credits?: number;
    refusedUntil?: Partial<Record<Kind, number>>;
}

const KEY = 'gnomeDeliveries';
const MINUTE = 60_000;
/** Six minutes and eleven (the OSRS wiki; the manual's "5-6" and "around 10"; on film an order of eleven, 14 July 2007). */
const TIME: Record<Kind, number> = { easy: 6 * MINUTE, hard: 11 * MINUTE };
/** "You cannot take another hard order for 5 minutes. For turning down an easy order, this time is much less (1-2 minutes)" (the manual). */
export const REFUSED_MINUTES: Record<Kind, number> = { easy: 2, hard: 5 };
const CREDITS: Record<Kind, number> = { easy: 1, hard: 3 };
/** Each twelve credits are a piece of food, up to ten. */
export const CREDITS_A_PIECE = 12;
export const MOST_CREDITS = 120;

export const deliveriesOf = (player: Player): Deliveries => (player.savedMetadata[KEY] ??= {}) as Deliveries;

export const orderOf = (player: Player): Deliveries['order'] => deliveriesOf(player).order;

export const creditsOf = (player: Player): number => deliveriesOf(player).credits ?? 0;
export const piecesOf = (player: Player): number => Math.floor(creditsOf(player) / CREDITS_A_PIECE);

/** The order offered: the last one of its kind until it is answered, or a new one. */
export const offer = (player: Player, kind: Kind): Order => {
    const deliveries = deliveriesOf(player);
    deliveries.offered ??= {};
    const { [kind]: open } = deliveries.offered;
    const asked = open && customerOf(open.customer);
    if (open && asked && isWithinReach(player, asked)) {
        return open;
    }
    const customers = ordering(player, kind);
    const menu = menuFor(kind);
    const made = {
        kind,
        customer: customers[randomBetween(0, customers.length - 1)].npc,
        dish: menu[randomBetween(0, menu.length - 1)].dish,
    };
    deliveries.offered[kind] = made;
    return made;
};

export const accept = (player: Player, order: Order, now = Date.now()): void => {
    const deliveries = deliveriesOf(player);
    delete deliveries.offered?.[order.kind];
    deliveries.order = { ...order, until: now + TIME[order.kind] };
};

export const refuse = (player: Player, { kind }: Order, now = Date.now()): void => {
    const deliveries = deliveriesOf(player);
    delete deliveries.offered?.[kind];
    (deliveries.refusedUntil ??= {})[kind] = now + REFUSED_MINUTES[kind] * MINUTE;
};

/** How long nothing of the kind is offered yet, in ms; 0 when it is. */
export const refusedFor = (player: Player, kind: Kind, now = Date.now()): number =>
    Math.max(0, (deliveriesOf(player).refusedUntil?.[kind] ?? 0) - now);

/** 'X minutes', 'a minute' or 'less than a minute'. */
export const inMinutes = (ms: number): string => {
    const minutes = Math.floor(ms / MINUTE);
    return minutes === 0 ? 'less than a minute' : minutes === 1 ? 'a minute' : `${minutes} minutes`;
};

/** Ends the order; with it delivered, its credits are the player's. */
export const endOrder = (player: Player, delivered: boolean): void => {
    const deliveries = deliveriesOf(player);
    if (delivered && deliveries.order) {
        deliveries.credits = Math.min(MOST_CREDITS, creditsOf(player) + CREDITS[deliveries.order.kind]);
    }
    delete deliveries.order;
};

/** Takes the credits of the food the player has had brought. */
export const spendCredits = (player: Player, pieces: number): void => {
    deliveriesOf(player).credits = creditsOf(player) - pieces * CREDITS_A_PIECE;
};

/** The credits' box after a delivery, as on film (14 July 2007 and 11 August 2008): those short of the next piece, and the pieces. */
export const creditsLine = (credits: number): string => {
    const pieces = Math.floor(credits / CREDITS_A_PIECE);
    const towards = credits % CREDITS_A_PIECE;
    return `You have ${towards === 0 ? 'no' : towards} credits towards your free delivery token. ${
        pieces === 0
            ? 'You are not eligible to get gnome food delivered to you yet.'
            : `You may get ${pieces} pieces of gnome food delivered to you.`
    }`;
};

/** The whole minutes left, as the box has them: "about 5" once "less than 6" was told. */
export const minutesLeft = (until: number, now = Date.now()): number => Math.max(1, Math.floor((until - now) / MINUTE));

/** The minutes an order has less than: 10 as soon as ten are left of eleven; none when it is late. */
export const minutesUp = (until: number, now = Date.now()): number => Math.ceil((until - now) / MINUTE);

export const timeLine = (minutes: number): string =>
    `You have less than ${minutes === 1 ? 'a minute' : `${minutes} minutes`} to deliver your current Aluft Aloft Delivery.`;
