import { gameId } from '@engine/config/item-keys';
import { random, randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import * as data from '../../../../data/config/digsite.json';
import { turnsUp } from './stages';

/** One thing that may turn up, or nothing where it has no item. */
export interface Find {
    item?: string;
    /** From so many to so many; one unless given. */
    amount?: number[];
    says: string;
    /** What the box shows in the item's place. */
    shows?: string;
    inBox?: boolean;
}
export type FindRow = Find & { weight: number; else?: Find };
export type FindTable = readonly FindRow[];

export const FINDS: Record<'training' | 'level1' | 'level2' | 'level3' | 'specimenTray' | 'panning', FindTable> = data;

/** What turns up for the player this time. */
export const rollFind = (player: Player, table: FindTable): Find => {
    let roll = random() * table.reduce((all, { weight }) => all + weight, 0);
    const row = table.find(({ weight }) => {
        roll -= weight;
        return roll < 0;
    })!;
    return turnsUp(player, row.item) ? row : (row.else ?? row);
};

export const givesFind = (player: Player, { item, amount: [least, most] = [1, 1] }: Find): void => {
    if (item) {
        giveOrDrop(player, { itemId: gameId(item), amount: randomBetween(least, most) });
    }
};
