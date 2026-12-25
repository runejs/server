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
}

export type Kind = 'easy' | 'hard';

export const CUSTOMERS: Record<Kind, Customer[]> = { easy: data.easy as Customer[], hard: data.hard as Customer[] };

/** Those a new order may be for. */
export const ordering = (kind: Kind): Customer[] => CUSTOMERS[kind].filter(({ noWayYet }) => noWayYet === undefined);

export const customerOf = (npc: string): Customer | undefined => [...CUSTOMERS.easy, ...CUSTOMERS.hard].find(each => each.npc === npc);
