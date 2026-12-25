import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import * as data from '../../../../data/config/farming.json';

/**
 * Sacks for ten potatoes, onions or cabbages, and baskets for five apples, oranges, tomatoes, strawberries or bananas, one kind to each
 * (Jagex's manual, 1876, 2 November 2006). "Fill" and "Remove-one" are the cache's.
 *
 * UNVERIFIED (MR-81): the lines, and that "Fill" takes of the first kind the player carries. A film of a sack filled would settle both.
 */
interface Load {
    /** The empty sack or basket, and what it is called. */
    empty: string;
    called: string;
    holds: number;
    /** What is in it, and how the full ones' keys begin: `rs:potatoes`, and `rs:potatoes_4` with four of them in it. */
    of: string;
    full: string;
    amount: number;
}

const { ___source, ...containers } = data.containers;
const kinds = Object.entries(containers).flatMap(([empty, { called, holds, of }]) =>
    Object.entries(of as Record<string, string>).map(([thing, full]) => ({ empty, called, holds, of: thing, full })),
);
/** Every sack and basket with something in it, by its key. */
const loads = new Map<string, Load>(
    kinds.flatMap(kind =>
        Array.from({ length: kind.holds }, (_, more) => [`${kind.full}_${more + 1}`, { ...kind, amount: more + 1 }] as const),
    ),
);
const EMPTIES = Object.keys(containers);

const keyWith = ({ empty, full }: Pick<Load, 'empty' | 'full'>, amount: number): string => (amount === 0 ? empty : `${full}_${amount}`);

const setSlot = (player: Player, slot: number, key: string): void => {
    const item = { itemId: gameId(key), amount: 1 };
    player.inventory.set(slot, item);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, item);
};

/** Puts so many of a thing that the player carries into what lies in a slot. */
const fill = (player: Player, slot: number, into: Omit<Load, 'amount'>, has: number): void => {
    const goes = Math.min(into.holds - has, player.inventory.amount(gameId(into.of)));
    for (let gone = 0; gone < goes; gone++) {
        player.removeFirstItem(gameId(into.of));
    }
    setSlot(player, slot, keyWith(into, has + goes));
};

const fills = ({ player, itemId, itemSlot }: ItemInteractionAction): void => {
    const key = findItem(itemId)!.key;
    const load = loads.get(key);
    const into = load ?? kinds.find(({ empty, of }) => empty === key && player.inventory.has(gameId(of)));
    if (load && load.amount === load.holds) {
        player.sendMessage(`The ${load.called} is already full.`);
    } else if (!into || !player.inventory.has(gameId(into.of))) {
        player.sendMessage("You don't have anything to put in it.");
    } else {
        fill(player, itemSlot, into, load?.amount ?? 0);
    }
};

const removesOne = ({ player, itemId, itemSlot }: ItemInteractionAction): void => {
    const load = loads.get(findItem(itemId)!.key)!;
    if (!player.inventory.hasSpace()) {
        player.sendMessage("You don't have enough inventory space to do that.");
        return;
    }
    setSlot(player, itemSlot, keyWith(load, load.amount - 1));
    player.giveItem(gameId(load.of));
};

/** One thing used on a sack or basket: as "Fill", with that thing. */
const used = ({ player, usedItem, usedSlot, usedWithItem, usedWithSlot }: ItemOnItemAction): void => {
    const keys = [findItem(usedItem.itemId)!.key, findItem(usedWithItem.itemId)!.key];
    const thing = keys.findIndex(key => kinds.some(({ of }) => of === key));
    const slot = thing === 0 ? usedWithSlot : usedSlot;
    const key = keys[1 - thing];
    const load = loads.get(key);
    const into = load ?? kinds.find(({ empty, of }) => empty === key && of === keys[thing]);
    // An empty one takes any of its kinds, so what is not for it has something in it
    if (!into || into.of !== keys[thing]) {
        player.sendMessage(`There is something else in the ${load!.called} already.`);
    } else if (load && load.amount === load.holds) {
        player.sendMessage(`The ${load.called} is already full.`);
    } else {
        fill(player, slot, into, load?.amount ?? 0);
    }
};

export default {
    pluginId: 'rs:sacks_and_baskets',
    hooks: [
        { type: 'item_interaction', itemIds: [...EMPTIES, ...loads.keys()], options: 'fill', handler: fills },
        { type: 'item_interaction', itemIds: [...loads.keys()], options: 'remove-one', handler: removesOne },
        ...EMPTIES.map(empty => {
            const its = kinds.filter(kind => kind.empty === empty);
            return {
                type: 'item_on_item' as const,
                items: its.flatMap(({ of }) =>
                    [empty, ...[...loads].filter(([, load]) => load.empty === empty).map(([key]) => key)].map(into => ({
                        item1: of,
                        item2: into,
                    })),
                ),
                handler: used,
            };
        }),
    ],
} satisfies ContentPlugin;
