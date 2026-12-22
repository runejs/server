import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ItemOnItemAction, ItemOnItemActionHook } from '@engine/action/pipe/item-on-item.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { itemSelectionDialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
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
type Cut = { item: string; level: number; xp: number };
const cutsOf = (log: Log) => log as Log & { shortbow?: Cut; longbow?: Cut; stock?: Cut };
const productsOf = (log: Log): string[] => {
    const { shortbow, longbow, stock } = cutsOf(log);
    return [
        ...(log.shafts > 0 ? [ARROW_SHAFT] : []),
        ...[shortbow, longbow, stock].filter((cut): cut is Cut => !!cut).map(cut => cut.item),
    ];
};

/** The cut that gives a product: its level and XP. None for shafts, which have their own. */
const cutFor = (log: Log, product: string): Cut | undefined => {
    const { shortbow, longbow, stock } = cutsOf(log);
    return [shortbow, longbow, stock].find(cut => cut?.item === product);
};

/** Whether there is a log to cut and the level for the product, saying so when the level is short. */
const canCut = (player: Player, log: Log, product: string): boolean => {
    if (!player.inventory.has(gameId(log.log))) {
        return false;
    }
    const cut = cutFor(log, product);
    if (cut && level(player) < cut.level) {
        player.sendMessage(`You need a Fletching level of at least ${cut.level} to make ${article(nameOf(product).toLowerCase())}.`);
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
        const cut = cutFor(log, product)!;
        const { shortbow, longbow } = cutsOf(log);
        xp = cut.xp;
        // Recorded: 'You carefully cut the wood into a crossbow stock.' (r227/cap1723)
        message = `You carefully cut the wood into a ${cut === shortbow ? 'shortbow' : cut === longbow ? 'longbow' : 'crossbow stock'}.`;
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

/**
 * Whether there is room for what two stacks make, saying so when not, before anything is taken: none while the pack is
 * full and either stack is more than the set uses (Lost City's check, the same at each of the four places that have it).
 */
const roomFor = (player: Player, product: string, count: number, stacks: [key: string, uses: number][], refusal: string[]): boolean => {
    if (player.inventory.canFit({ itemId: gameId(product), amount: count }) || stacks.every(([key, uses]) => held(player, key) <= uses)) {
        return true;
    }
    refusal.forEach(line => player.sendMessage(line));
    return false;
};

const HEADLESS_SET = 15;

/** Feathers on arrow shafts: up to fifteen headless arrows, an XP each. */
const headlessArrows = ({ player }: ItemOnItemAction): void => {
    const count = Math.min(held(player, FEATHER), held(player, ARROW_SHAFT), HEADLESS_SET);
    if (count < 1) {
        return;
    }
    const stacks: [string, number][] = [
        [FEATHER, HEADLESS_SET],
        [ARROW_SHAFT, HEADLESS_SET],
    ];
    if (!roomFor(player, HEADLESS_ARROW, count, stacks, ['You do not have enough inventory space for the headless arrows.'])) {
        return;
    }
    takeFrom(player, FEATHER, count);
    takeFrom(player, ARROW_SHAFT, count);
    player.giveItem({ itemId: gameId(HEADLESS_ARROW), amount: count });
    player.skills.addExp('fletching', count * data.headlessXpEach);
    player.playSound(data.sounds.fletch);
    player.sendMessage(count > 1 ? `You attach feathers to ${count} arrow shafts.` : 'You attach a feather to an arrow shaft.');
};

/**
 * A set made from two stacks, up to the set's size: arrowheads on headless arrows, feathers on dart tips. `noRoom` is
 * what is said, and nothing made, with no room for it; a set without one falls to the ground, as Lost City's arrows do.
 */
const makeSet =
    (made: Made, other: string, message: (count: number) => string, noRoom?: string[]) =>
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
        const stacks: [string, number][] = [
            [made.item, made.count],
            [other, made.count],
        ];
        if (noRoom && !roomFor(player, made.product, count, stacks, noRoom)) {
            return;
        }
        takeFrom(player, made.item, count);
        takeFrom(player, other, count);
        giveOrDrop(player, { itemId: gameId(made.product), amount: count });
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
        // The gem's own cutting animation and the chisel (Lost City's opal row, OSRS); a pearl has neither
        const look = tip as { animation?: number; sound?: string };
        if (look.animation !== undefined) {
            player.playAnimation(look.animation);
        }
        if (look.sound) {
            player.playSound(look.sound);
        }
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
    const stacks: [string, number][] = [
        [FEATHER, feathersEach],
        ['rs:ogre_arrow_shaft', 1],
    ];
    if (!roomFor(player, 'rs:flighted_ogre_arrow', count, stacks, ["You don't have enough inventory space to feather any shafts."])) {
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
    // No check for room in Lost City's script either
    giveOrDrop(player, { itemId: gameId('rs:ogre_arrow'), amount: count });
    player.skills.addExp('fletching', count * xpEach);
    player.sendMessage(count > 1 ? `You make ${count} ogre arrows.` : 'You make an ogre arrow.');
};

/**
 * A stock on its limbs, a hammer held: the unstrung crossbow, with the pair's own animation and fletch_crossbow, a tick
 * after the use (recorded, r227/cap89). Without a hammer nothing is made.
 * UNVERIFIED (MF-13): nothing is said then either; no source has the line. A 2006-07 video would settle it.
 *
 * UNVERIFIED (N7): one pair a use. OSRS of 2024 attaches one every two ticks in runs (recorded, other players); how a run
 * starts isn't seen, and nothing says 2006 had them. A video of 2006-07 of limbs attached would settle it.
 */
const attachLimbs =
    (limbs: (typeof data.limbs)[number]) =>
    async ({ player }: ItemOnItemAction): Promise<void> => {
        if (!player.inventory.has(gameId('rs:hammer'))) {
            return;
        }
        if (level(player) < limbs.level) {
            void player.sendMessage(
                `You need a Fletching level of at least ${limbs.level} to make ${article(nameOf(limbs.product).toLowerCase())}.`,
                true,
            );
            return;
        }
        try {
            await player.tickQueue.requestTicks({ ticks: 1, type: QueueType.WEAK });
        } catch {
            return;
        }
        if (!player.inventory.has(gameId(limbs.stock)) || !player.inventory.has(gameId(limbs.limbs))) {
            return;
        }
        player.removeFirstItem(gameId(limbs.stock));
        player.removeFirstItem(gameId(limbs.limbs));
        player.giveItem(limbs.product);
        player.skills.addExp('fletching', limbs.xp);
        player.playAnimation(limbs.animation);
        player.playSound(data.sounds.fletchCrossbow);
        player.sendMessage('You attach the stock to the limbs and create an unstrung crossbow.');
    };

/**
 * A crossbow string on an unstrung crossbow strings it.
 * UNVERIFIED (MF-14): in silence and without an animation; OSRS's are not in the 435, and no source has a line. A 2006-07
 * video would settle both.
 */
const stringCrossbow =
    (bow: (typeof data.crossbowStringing)[number]) =>
    ({ player }: ItemOnItemAction): void => {
        if (level(player) < bow.level) {
            void player.sendMessage(
                `You need a Fletching level of at least ${bow.level} to make ${article(nameOf(bow.product).toLowerCase())}.`,
                true,
            );
            return;
        }
        player.removeFirstItem(gameId(bow.item));
        player.removeFirstItem(gameId('rs:crossbow_string'));
        player.giveItem(bow.product);
        player.skills.addExp('fletching', bow.xp);
    };

const GRAPPLE = data.grapple;

/** Takes one of an item, off its stack when it has one. */
const takeOne = (player: Player, key: string): void => {
    const slot = player.inventory.findIndex(gameId(key));
    const stack = player.inventory.items[slot];
    if (stack) {
        player.inventory.set(slot, stack.amount > 1 ? { itemId: stack.itemId, amount: stack.amount - 1 } : null);
    }
};

/**
 * The mith grapple's two steps, each a tick after the use with fletch and its own line (recorded, OSRS cap801): a grapple tip
 * on one mithril bolt, then a rope on that.
 * UNVERIFIED (MF-28): no animation is played; OSRS's for the first step, 8476, is later than the 435 cache.
 */
const makeGrapple =
    ([one, other]: [string, string], product: string, line: string, needs = 0, xp = 0) =>
    async ({ player }: ItemOnItemAction): Promise<void> => {
        if (level(player) < needs) {
            void player.sendMessage(
                `You need a Fletching level of at least ${needs} to make ${article(nameOf(product).toLowerCase())}.`,
                true,
            );
            return;
        }
        try {
            await player.tickQueue.requestTicks({ ticks: 1, type: QueueType.WEAK });
        } catch {
            return;
        }
        if (!player.inventory.has(gameId(one)) || !player.inventory.has(gameId(other))) {
            return;
        }
        takeOne(player, one);
        takeOne(player, other);
        player.giveItem(gameId(product));
        player.skills.addExp('fletching', xp);
        player.playSound(GRAPPLE.sound);
        player.sendMessage(line);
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
        ...data.limbs.map(
            limbs =>
                ({ type: 'item_on_item', items: [pair(limbs.stock, limbs.limbs)], handler: attachLimbs(limbs) }) as ItemOnItemActionHook,
        ),
        ...data.crossbowStringing.map(
            bow =>
                ({
                    type: 'item_on_item',
                    items: [pair('rs:crossbow_string', bow.item)],
                    handler: stringCrossbow(bow),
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
        {
            type: 'item_on_item',
            items: [pair(GRAPPLE.tip, GRAPPLE.bolt)],
            handler: makeGrapple([GRAPPLE.tip, GRAPPLE.bolt], GRAPPLE.unfinished, GRAPPLE.tipped, GRAPPLE.level, GRAPPLE.xp),
        } as ItemOnItemActionHook,
        {
            type: 'item_on_item',
            items: [pair(GRAPPLE.rope, GRAPPLE.unfinished)],
            handler: makeGrapple([GRAPPLE.rope, GRAPPLE.unfinished], GRAPPLE.product, GRAPPLE.roped),
        } as ItemOnItemActionHook,
        ...data.tippedBolts.map(
            tipped =>
                ({
                    type: 'item_on_item',
                    items: [pair(tipped.tips, tipped.bolts)],
                    handler: makeSet({ ...tipped, item: tipped.tips }, tipped.bolts, count => `You fletch ${count} bolts.`, [
                        'You do not have enough inventory space for the tipped bolts.',
                    ]),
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
                    handler: makeSet(
                        dart,
                        FEATHER,
                        count => (count > 1 ? `You finish making ${count} darts.` : 'You finish making one dart.'),
                        ["You'll need to clear some space in your inventory for the darts before you start", 'fletching.'],
                    ),
                }) as ItemOnItemActionHook,
        ),
    ],
} as ContentPlugin;
