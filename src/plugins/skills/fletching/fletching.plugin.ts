import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ItemOnItemAction, ItemOnItemActionHook } from '@engine/action/pipe/item-on-item.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { itemSelectionDialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { makeInBatches } from '@plugins/skills/crafting/batch';
import * as data from '../../../../data/config/fletching.json';

/**
 * Fletching (data/config/fletching.json, from Lost City 377): a knife on logs cuts arrow shafts or an unstrung bow,
 * as many as the player picks in the 435 cache's "What would you like to make?" chatbox (Make 1, 5, 10 or X); a bow
 * string on an unstrung bow strings it; feathers on shafts, arrowheads on headless arrows and feathers on dart tips
 * make a set of fifteen (ten darts) at a time.
 */

type Log = (typeof data.logs)[number];
type Made = { item: string; product: string; count: number; level: number; xp: number };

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

const bowOf = (log: Log, product: string) => (product === log.shortbow.item ? log.shortbow : log.longbow);

/** Whether there is a log to cut and the level for the product, saying so when the level is short. */
const canCut = (player: Player, log: Log, product: string): boolean => {
    if (!player.inventory.has(gameId(log.log))) {
        return false;
    }
    const bow = product === ARROW_SHAFT ? undefined : bowOf(log, product);
    if (bow && level(player) < bow.level) {
        player.sendMessage(`You need a Fletching level of at least ${bow.level} to make ${article(nameOf(product).toLowerCase())}.`);
        return false;
    }
    return true;
};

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
        const bow = bowOf(log, product);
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
 * A knife on logs: the "What would you like to make?" chatbox (Make 1, 5, 10 or X on each product), then the cuts at
 * the batch rhythm OSRS records for them: the knife's animation (1248) on the tick of the choice, the first cut two
 * ticks later with the next animation, then one every three (dialogue/cap1140 t16799, 16843, 16885, 17027;
 * r227/cap1723 t438, 836, 6261, 6617: every click that reached the server in its own tick; the ones that came late,
 * such as cap1140 t16745 and cap1723 t5597, show the same rhythm a tick on).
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
    await makeInBatches(player, chosen.amount, {
        ready: () => canCut(player, log, product),
        // No sound: OSRS sends none for cutting logs, nor does Lost City's cut_logs.rs2 (fletch is the feathers' and tips')
        start: () => player.playAnimation(data.animation),
        make: () => cutOnce(player, log, product),
    });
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

/** A chisel on a gem: its bolt tips (Crossbows, July 2006). */
const boltTips =
    (tip: (typeof data.boltTips)[number]) =>
    ({ player }: ItemOnItemAction): void => {
        if (level(player) < tip.level) {
            void player.sendMessage(`You need a Fletching level of ${tip.level} to make ${nameOf(tip.tips).toLowerCase()}.`, true);
            return;
        }
        player.removeFirstItem(gameId(tip.gem));
        player.giveItem({ itemId: gameId(tip.tips), amount: tip.count });
        player.skills.addExp('fletching', tip.xp);
        player.sendMessage('You use your chisel to fletch small bolt tips.');
    };

/** Whether the player has begun Big Chompy Bird Hunting, which ogre arrows need; says so when not. */
const huntingChompies = (player: Player): boolean => {
    if (questStageReached(questProgressOf(player, data.ogre.quest), 1)) {
        return true;
    }
    player.sendMessage("You're not sure what you would make with these.");
    return false;
};

const ogreLevel = (player: Player): boolean => {
    if (level(player) >= data.ogre.level) {
        return true;
    }
    void player.sendMessage(`You need a Fletching level of ${data.ogre.level} to do that.`, true);
    return false;
};

/** A knife on achey logs: two to six ogre arrow shafts. */
const ogreShafts = ({ player }: ItemOnItemAction): void => {
    if (!huntingChompies(player) || !ogreLevel(player)) {
        return;
    }
    const { log, min, max, xpEach } = data.ogre.shafts;
    const count = randomBetween(min, max);
    player.removeFirstItem(gameId(log));
    player.giveItem({ itemId: gameId('rs:ogre_arrow_shaft'), amount: count });
    player.skills.addExp('fletching', count * xpEach);
    player.sendMessage(`You carefully cut the wood into ${count} arrow shafts.`);
};

/** A chisel on wolf bones: two to six wolfbone arrowtips, XP in Fletching and Crafting both (Lost City's). */
const wolfboneTips = ({ player }: ItemOnItemAction): void => {
    if (!huntingChompies(player) || !ogreLevel(player)) {
        return;
    }
    if (player.skills.getLevel('crafting') < data.ogre.level) {
        void player.sendMessage(`You need a Crafting level of ${data.ogre.level} to do that.`, true);
        return;
    }
    const count = randomBetween(2, 6);
    player.removeFirstItem(gameId('rs:bones_wolf'));
    player.giveItem({ itemId: gameId(data.ogre.arrows.tips), amount: count });
    player.skills.addExp('fletching', count * 2.5);
    player.skills.addExp('crafting', count * 2.5);
    player.sendMessage(`You chisel ${count} wolf bone arrow tips.`);
};

/** Feathers on ogre shafts: four to a shaft, up to six. */
const flightOgreArrows = ({ player }: ItemOnItemAction): void => {
    if (!huntingChompies(player) || !ogreLevel(player)) {
        return;
    }
    const { feathersEach, most, xpEach } = data.ogre.flight;
    const count = Math.min(Math.floor(held(player, FEATHER) / feathersEach), held(player, 'rs:ogre_arrow_shaft'), most);
    if (count < 1) {
        player.sendMessage('You need at least 4 matching feathers to make an ogre arrow.');
        return;
    }
    takeFrom(player, FEATHER, count * feathersEach);
    takeFrom(player, 'rs:ogre_arrow_shaft', count);
    player.giveItem({ itemId: gameId('rs:flighted_ogre_arrow'), amount: count });
    player.skills.addExp('fletching', count * xpEach);
    player.sendMessage(
        count > 1
            ? `You attach ${count * feathersEach} feathers to ${count} ogre arrow shafts.`
            : 'You attach four feathers to an ogre arrow shaft.',
    );
};

/** Wolfbone arrowtips on flighted ogre arrows, up to six. */
const ogreArrows = ({ player }: ItemOnItemAction): void => {
    if (!huntingChompies(player) || !ogreLevel(player)) {
        return;
    }
    const { tips, most, xpEach } = data.ogre.arrows;
    const count = Math.min(held(player, 'rs:flighted_ogre_arrow'), held(player, tips), most);
    if (count < 1) {
        return;
    }
    takeFrom(player, 'rs:flighted_ogre_arrow', count);
    takeFrom(player, tips, count);
    player.giveItem({ itemId: gameId('rs:ogre_arrow'), amount: count });
    player.skills.addExp('fletching', count * xpEach);
    player.sendMessage(count > 1 ? `You make ${count} ogre arrows.` : 'You make an ogre arrow.');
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
        ...data.bolts.map(
            bolt =>
                ({
                    type: 'item_on_item',
                    items: [pair(FEATHER, bolt.item)],
                    handler: makeSet(bolt, FEATHER, count => `You fletch ${count} bolts.`),
                }) as ItemOnItemActionHook,
        ),
        ...data.boltTips.map(
            tip => ({ type: 'item_on_item', items: [pair('rs:chisel', tip.gem)], handler: boltTips(tip) }) as ItemOnItemActionHook,
        ),
        ...data.tippedBolts.map(
            tipped =>
                ({
                    type: 'item_on_item',
                    items: [pair(tipped.tips, tipped.bolts)],
                    handler: makeSet({ ...tipped, item: tipped.tips }, tipped.bolts, count => `You fletch ${count} bolts.`),
                }) as ItemOnItemActionHook,
        ),
        { type: 'item_on_item', items: [pair(KNIFE, data.ogre.shafts.log)], handler: ogreShafts } as ItemOnItemActionHook,
        { type: 'item_on_item', items: [pair('rs:chisel', 'rs:bones_wolf')], handler: wolfboneTips } as ItemOnItemActionHook,
        { type: 'item_on_item', items: [pair(FEATHER, 'rs:ogre_arrow_shaft')], handler: flightOgreArrows } as ItemOnItemActionHook,
        {
            type: 'item_on_item',
            items: [pair(data.ogre.arrows.tips, 'rs:flighted_ogre_arrow')],
            handler: ogreArrows,
        } as ItemOnItemActionHook,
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
