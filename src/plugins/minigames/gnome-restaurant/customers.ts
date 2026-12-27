import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { Player } from '@engine/world/actor/player/player';
import * as data from '../../../../data/config/gnome-deliveries.json';

/** Somebody who has food brought by Aluft Aloft (data/config/gnome-deliveries.json). */
export interface Customer {
    npc: string;
    name: string;
    /** As Gianne jnr. names one he is more polite about. */
    called?: string;
    /** As one hands over to them, where it is short of the name. */
    to?: string;
    /** Where Gianne says they are. */
    hint: string;
    thanks: string;
    /** What the hard ones may tip that others do not. */
    tips?: 'explorer' | 'inventor' | 'pilot' | 'wizard';
    /** Nobody can walk there yet, so nobody is sent. */
    noWayYet?: string;
    /** Only who has done this quest can walk there, and is sent. */
    quest?: string;
}

export type Kind = 'easy' | 'hard';

export const CUSTOMERS: Record<Kind, Customer[]> = { easy: data.easy as Customer[], hard: data.hard as Customer[] };

/** Whether this player can bring them anything. */
export const isWithinReach = (player: Player, { noWayYet, quest }: Customer): boolean =>
    noWayYet === undefined && (quest === undefined || questProgressOf(player, quest) === 'complete');

/** Those a new order of theirs may be for. */
export const ordering = (player: Player, kind: Kind): Customer[] => CUSTOMERS[kind].filter(each => isWithinReach(player, each));

export const customerOf = (npc: string): Customer | undefined => [...CUSTOMERS.easy, ...CUSTOMERS.hard].find(each => each.npc === npc);
