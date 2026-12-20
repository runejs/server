import type { ItemOnItemAction, ItemOnItemActionHook } from '@engine/action/pipe/item-on-item.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { itemSelectionDialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import * as data from '../../../../data/config/fletching.json';

/**
 * Fletching (data/config/fletching.json, from Lost City 377): a knife on logs cuts arrow shafts or an unstrung bow,
 * as many as the player picks in the 435 cache's "What would you like to make?" chatbox (Make 1, 5, 10 or X); a bow
 * string on an unstrung bow strings it; feathers on shafts, arrowheads on headless arrows and feathers on dart tips
 * make a set of fifteen (ten darts) at a time.
 */

type Log = (typeof data.logs)[number];
type Made = (typeof data.arrows)[number] | (typeof data.darts)[number] | (typeof data.stringing)[number];

const KNIFE = 'rs:knife';
const FEATHER = 'rs:feather';
const ARROW_SHAFT = 'rs:arrow_shaft';
const HEADLESS_ARROW = 'rs:headless_arrow';
const BOW_STRING = 'rs:bow_string';

const level = (player: Player): number => player.skills.getLevel('fletching');
const nameOf = (key: string): string => findItem(gameId(key))?.name ?? key;
const article = (word: string): string => (/^[aeiou]/i.test(word) ? `an ${word}` : `a ${word}`);

/** The products a log offers, in the chatbox's order: shafts (normal logs only), the shortbow, the longbow. */
const productsOf = (log: Log): string[] => [...(log.shafts > 0 ? [ARROW_SHAFT] : []), log.shortbow.item, log.longbow.item];

/** One cut: the log into its product, with the XP and the message, or false when there is no more to cut. */
const cutOnce = (player: Player, log: Log, product: string): boolean => {
    const logId = gameId(log.log);
    if (!player.inventory.has(logId)) {
        return false;
    }
    let made = 1;
    let xp = log.shafts * data.shaftXpEach;
    let message = `You carefully cut the wood into ${log.shafts} arrow shafts.`;
    if (product !== ARROW_SHAFT) {
        const bow = product === log.shortbow.item ? log.shortbow : log.longbow;
        if (level(player) < bow.level) {
            player.sendMessage(`You need a Fletching level of at least ${bow.level} to make ${article(nameOf(product).toLowerCase())}.`);
            return false;
        }
        xp = bow.xp;
        message = `You carefully cut the wood into a ${bow === log.shortbow ? 'shortbow' : 'longbow'}.`;
    } else {
        made = log.shafts;
    }
    player.removeFirstItem(logId);
    player.giveItem({ itemId: gameId(product), amount: made });
    player.skills.addExp('fletching', xp);
    player.sendMessage(message);
    return true;
};

/**
 * A knife on logs: the "What would you like to make?" chatbox (Make 1, 5, 10 or X on each product), then the cuts, a
 * few ticks each, while there are logs.
 */
const knifeOnLog = async ({ player, usedItem, usedWithItem }: ItemOnItemAction): Promise<void> => {
    const logId = usedItem.itemId === gameId(KNIFE) ? usedWithItem.itemId : usedItem.itemId;
    const log = data.logs.find(each => gameId(each.log) === logId);
    if (!log) {
        return;
    }
    let chosen: { itemId: number; amount: number };
    try {
        chosen = await itemSelectionDialogue(
            player,
            'MAKING',
            productsOf(log).map(product => ({ itemId: gameId(product), itemName: nameOf(product) })),
        );
    } catch {
        return;
    }
    const product = productsOf(log).find(each => gameId(each) === chosen.itemId)!;
    for (let made = 0; made < chosen.amount; made++) {
        try {
            await player.tickQueue.requestTicks({ ticks: made === 0 ? 1 : data.cutTicks, type: QueueType.WEAK });
        } catch {
            return;
        }
        player.playAnimation(data.animation);
        player.playSound(data.sounds.fletch);
        if (!cutOnce(player, log, product)) {
            return;
        }
    }
};

/** A bow string on an unstrung bow. */
const stringBow = ({ player, usedItem, usedWithItem }: ItemOnItemAction): void => {
    const bowId = usedItem.itemId === gameId(BOW_STRING) ? usedWithItem.itemId : usedItem.itemId;
    const bow = data.stringing.find(each => gameId(each.item) === bowId);
    if (!bow) {
        return;
    }
    if (level(player) < bow.level) {
        player.sendMessage(`You need level ${bow.level} Fletching to string that bow.`);
        return;
    }
    player.removeFirstItem(bowId);
    player.removeFirstItem(gameId(BOW_STRING));
    player.giveItem(bow.product);
    player.skills.addExp('fletching', bow.xp);
    player.playSound(data.sounds.string);
    player.sendMessage('You add a string to the bow.');
};

/** Takes `amount` of an item from the stacks the player holds. */
const takeFrom = (player: Player, key: string, amount: number): void => {
    let left = amount;
    for (const slot of player.inventory.findAll(gameId(key))) {
        const stack = player.inventory.items[slot];
        if (!stack || left <= 0) {
            continue;
        }
        const taken = Math.min(stack.amount, left);
        left -= taken;
        if (stack.amount > taken) {
            player.inventory.set(slot, { itemId: stack.itemId, amount: stack.amount - taken });
        } else {
            player.inventory.remove(slot);
        }
    }
};

const held = (player: Player, key: string): number => player.inventory.amount(gameId(key));

/** Feathers on arrow shafts: up to fifteen headless arrows, an XP each. */
const headlessArrows = ({ player }: ItemOnItemAction): void => {
    const count = Math.min(held(player, FEATHER), held(player, ARROW_SHAFT), 15);
    if (count < 1) {
        return;
    }
    takeFrom(player, FEATHER, count);
    takeFrom(player, ARROW_SHAFT, count);
    player.giveItem({ itemId: gameId(HEADLESS_ARROW), amount: count });
    player.skills.addExp('fletching', count * data.headlessXpEach);
    player.playSound(data.sounds.fletch);
    player.sendMessage(count > 1 ? `You attach feathers to ${count} arrow shafts.` : 'You attach a feather to an arrow shaft.');
};

/** A set made from two stacks, up to the set's size: arrowheads on headless arrows, feathers on dart tips. */
const makeSet =
    (made: Made, other: string, message: (count: number) => string) =>
    ({ player }: ItemOnItemAction): void => {
        const product = nameOf(made.product).toLowerCase();
        if (level(player) < made.level) {
            void player.sendMessage(`You need a Fletching level of ${made.level} to make ${product}s.`, true);
            return;
        }
        const count = Math.min(held(player, made.item), held(player, other), made.count);
        if (count < 1) {
            return;
        }
        takeFrom(player, made.item, count);
        takeFrom(player, other, count);
        player.giveItem({ itemId: gameId(made.product), amount: count });
        player.skills.addExp('fletching', count * made.xp);
        player.playSound(data.sounds.fletch);
        player.sendMessage(message(count));
    };

const pair = (a: string, b: string) => ({ item1: gameId(a), item2: gameId(b) });

export default {
    pluginId: 'rs:fletching',
    hooks: [
        { type: 'item_on_item', items: data.logs.map(log => pair(KNIFE, log.log)), handler: knifeOnLog } as ItemOnItemActionHook,
        { type: 'item_on_item', items: data.stringing.map(bow => pair(BOW_STRING, bow.item)), handler: stringBow } as ItemOnItemActionHook,
        { type: 'item_on_item', items: [pair(FEATHER, ARROW_SHAFT)], handler: headlessArrows } as ItemOnItemActionHook,
        ...data.arrows.map(
            arrow =>
                ({
                    type: 'item_on_item',
                    items: [pair(HEADLESS_ARROW, arrow.item)],
                    handler: makeSet(arrow, HEADLESS_ARROW, count => `You attach ${arrow.metal} arrowtips to ${count} headless arrows.`),
                }) as ItemOnItemActionHook,
        ),
        ...data.darts.map(
            dart =>
                ({
                    type: 'item_on_item',
                    items: [pair(FEATHER, dart.item)],
                    handler: makeSet(dart, FEATHER, count =>
                        count > 1 ? `You finish making ${count} darts.` : 'You finish making one dart.',
                    ),
                }) as ItemOnItemActionHook,
        ),
    ],
} as ContentPlugin;
