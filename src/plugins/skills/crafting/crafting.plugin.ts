import type { ItemOnItemAction, ItemOnItemActionHook } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { itemSelectionDialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { statRandom } from '@engine/world/skill-util/stat-random';
import * as data from '../../../../data/config/crafting.json';
import { makeInBatches } from './batch';

/**
 * Crafting's hand work (data/config/crafting.json, from Lost City 377): cutting gems with a chisel (as many as the
 * player picks), battlestaves, stringing amulets and symbols, softening clay, throwing pots on a wheel and firing them
 * in an oven. Leather, glass and the furnace's jewellery are their own screens and come apart.
 */

const level = (player: Player): number => player.skills.getLevel('crafting');
const nameOf = (key: string): string => findItem(gameId(key))?.name ?? key;
const wait = (player: Player, ticks: number) => player.tickQueue.requestTicks({ ticks, type: QueueType.BATCH });

type Gem = (typeof data.gems)[number] & { slip?: { low: number; high: number }; name?: string; plural?: string };

/** One cut: the gem, or crushed gemstone on a slip (the semi-precious ones), or false when out of uncut gems. */
const cutOnce = (player: Player, gem: Gem): boolean => {
    if (!player.inventory.has(gameId(gem.uncut))) {
        return false;
    }
    player.playAnimation(gem.animation);
    player.playSound(data.sounds.chisel);
    player.removeFirstItem(gameId(gem.uncut));
    const name = gem.name ?? nameOf(gem.cut).toLowerCase();
    if (gem.slip && !statRandom(level(player), gem.slip.low, gem.slip.high)) {
        player.skills.addExp('crafting', Math.floor((gem.xp * 10 + 2) / 4) / 10);
        player.giveItem('rs:crushed_gemstone');
        // After the chisel, in its tick (OSRS, 18 of 18: 1846 t8529)
        player.playSound(data.sounds.smash);
        player.sendMessage(`You mis-hit the chisel and smash the ${name} to pieces!`);
        return true;
    }
    player.giveItem(gem.cut);
    player.skills.addExp('crafting', gem.xp);
    player.sendMessage(`You cut the ${name}.`);
    return true;
};

/** A chisel on an uncut gem: how many, then a cut at a time. */
const chiselGem = async ({ player, usedItem, usedWithItem }: ItemOnItemAction): Promise<void> => {
    const uncutId = usedItem.itemId === gameId('rs:chisel') ? usedWithItem.itemId : usedItem.itemId;
    const gem = data.gems.find(each => gameId(each.uncut) === uncutId) as Gem | undefined;
    if (!gem) {
        return;
    }
    if (level(player) < gem.level) {
        void player.sendMessage(
            `You need a Crafting level of ${gem.level} to cut ${gem.plural ?? `${nameOf(gem.cut).toLowerCase()}s`}.`,
            true,
        );
        return;
    }
    let amount: number;
    try {
        amount = (await itemSelectionDialogue(player, 'MAKING', [{ itemId: gameId(gem.cut), itemName: nameOf(gem.cut) }])).amount;
    } catch {
        return;
    }
    for (let cut = 0; cut < amount; cut++) {
        try {
            await wait(player, cut === 0 ? 1 : data.gemCutTicks);
        } catch {
            return;
        }
        if (!cutOnce(player, gem)) {
            return;
        }
    }
};

/** An orb on a battlestaff. */
const battlestaff =
    (staff: (typeof data.battlestaves)[number]) =>
    ({ player }: ItemOnItemAction): void => {
        if (level(player) < staff.level) {
            void player.sendMessage(`You need a Crafting level of ${staff.level} to make ${nameOf(staff.staff)}`, true);
            return;
        }
        player.removeFirstItem(gameId(staff.orb));
        player.removeFirstItem(gameId('rs:battlestaff'));
        player.giveItem(staff.staff);
        player.skills.addExp('crafting', staff.xp);
    };

/** A ball of wool on an unstrung amulet or symbol, or magic string where that is wanted: always four XP. */
const stringFor = (piece: (typeof data.stringing)[number]): string => piece.with ?? 'rs:ball_of_wool';
const stringIt =
    (piece: (typeof data.stringing)[number]) =>
    ({ player }: ItemOnItemAction): void => {
        player.removeFirstItem(gameId(piece.unstrung));
        player.removeFirstItem(gameId(stringFor(piece)));
        player.giveItem(piece.strung);
        player.skills.addExp('crafting', 4);
        player.sendMessage(`You put some string on your ${piece.name}.`);
    };

/** Clay into soft clay with a bowl, bucket or jug of water, which is left empty. */
const WATER = [
    ['rs:bowl_of_water', 'rs:bowl'],
    ['rs:bucket_of_water', 'rs:bucket'],
    ['rs:jug_of_water', 'rs:jug'],
] as const;
/** The second line comes two ticks after the first: on film, 27 January 2007 (YouTube, 48JsDRNXWAc at 4:01), as Lost City's. */
const softenClay =
    (water: string, emptied: string) =>
    async ({ player }: ItemOnItemAction): Promise<void> => {
        player.sendMessage('You mix the clay and water.');
        player.removeFirstItem(gameId('rs:clay'));
        player.removeFirstItem(gameId(water));
        player.giveItem(emptied);
        player.giveItem('rs:soft_clay');
        try {
            await wait(player, 2);
        } catch {
            return;
        }
        player.sendMessage('You now have some soft workable clay.');
    };

/** Soft clay on a potter's wheel: the pot, pie dish, bowl, plant pot or lid, three ticks at the wheel. */
const onWheel = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    if (item.itemId === gameId('rs:clay')) {
        player.sendMessage("This clay is too hard to craft. You'll need to soften it with some water.");
        return;
    }
    if (item.itemId !== gameId('rs:soft_clay')) {
        return;
    }
    let chosen: { itemId: number; amount: number };
    try {
        chosen = await itemSelectionDialogue(
            player,
            'MAKING',
            data.pottery.map(piece => ({ itemId: gameId(piece.unfired), itemName: nameOf(piece.fired) })),
        );
    } catch {
        return;
    }
    const piece = data.pottery.find(each => gameId(each.unfired) === chosen.itemId)!;
    // As many as chosen (recorded: two bowls, cap1757 t8428-8433), at the batch rhythm
    await makeInBatches(player, chosen.amount, {
        ready: () => {
            if (level(player) < piece.level) {
                void player.sendMessage(
                    `You need a Crafting level of ${piece.level} to make a ${nameOf(piece.fired).toLowerCase()}.`,
                    true,
                );
                return false;
            }
            return player.inventory.has(gameId('rs:soft_clay'));
        },
        start: () => {
            player.playSound(data.sounds.pottery);
            player.playAnimation(data.animations.wheel);
        },
        make: () => {
            if (!player.inventory.has(gameId('rs:soft_clay'))) {
                return false;
            }
            player.removeFirstItem(gameId('rs:soft_clay'));
            player.giveItem(piece.unfired);
            player.skills.addExp('crafting', piece.makeXp);
            player.sendMessage(`You make the clay into a ${nameOf(piece.fired).toLowerCase()}.`);
            return true;
        },
    });
};

type Pottery = (typeof data.pottery)[number];

/** Ticks from one piece out of the oven to the next going in (recorded, OSRS cap1757 t8444/8445). */
const NEXT_PIECE_TICKS = 1;

/** An unfired piece in a pottery oven: it hardens, then comes out whole or cracked (2004Scape's stat_random(180, 800)). */
const fire = async (player: Player, piece: Pottery): Promise<boolean> => {
    const unfired = gameId(piece.unfired);
    if (!player.inventory.has(unfired)) {
        return false;
    }
    const name = nameOf(piece.fired);
    player.sendMessage(`You put the ${name} in the oven.`);
    player.playSound(data.sounds.furnace);
    player.playAnimation(data.animations.oven);
    try {
        await wait(player, 3);
        player.sendMessage(`The ${name} hardens in the oven.`);
        await wait(player, 3);
    } catch {
        return false;
    }
    if (player.removeFirstItem(unfired) === -1) {
        return false;
    }
    if (statRandom(level(player), data.oven.low, data.oven.high)) {
        player.giveItem(piece.fired);
        player.skills.addExp('crafting', piece.fireXp);
        // On film: video 48JsDRNXWAc, 27 January 2007, at 6:18.
        // UNVERIFIED (MF-75): the film is from after our cache, and Lost City 377 has 'the'. A film from before November 2006
        // would settle it
        player.sendMessage(`You remove a ${name} from the oven.`);
    } else {
        player.sendMessage(`The ${name} cracks in the oven.`);
    }
    return true;
};

const inOven = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    const piece = data.pottery.find(each => gameId(each.unfired) === item.itemId);
    if (piece) {
        await fire(player, piece);
    }
};

/**
 * The oven's own "Fire": which piece and how many, then one after another (OSRS cap1757 t8435-8451).
 *
 * UNVERIFIED (CR-3): that 2006 asked with the potter's wheel's chatbox, "What would you like to make?"; OSRS's box of its
 * own, "What would you like to fire in the oven?", is not in the 435 cache. A 2006 video of an oven clicked would settle it.
 */
const fireOption = async ({ player }: ObjectInteractionAction): Promise<void> => {
    let chosen: { itemId: number; amount: number };
    try {
        chosen = await itemSelectionDialogue(
            player,
            'MAKING',
            data.pottery.map(piece => ({ itemId: gameId(piece.unfired), itemName: nameOf(piece.fired) })),
        );
    } catch {
        return;
    }
    const piece = data.pottery.find(each => gameId(each.unfired) === chosen.itemId)!;
    for (let fired = 0; fired < chosen.amount; fired++) {
        if (!(await fire(player, piece))) {
            return;
        }
        if (fired + 1 < chosen.amount) {
            try {
                await wait(player, NEXT_PIECE_TICKS);
            } catch {
                return;
            }
        }
    }
};

/** Steel studs on a leather body or chaps. */
const stud =
    (piece: (typeof data.studded)[number]) =>
    ({ player }: ItemOnItemAction): void => {
        if (level(player) < piece.level) {
            player.sendMessage(piece.tooLow);
            return;
        }
        player.removeFirstItem(gameId(piece.leather));
        player.removeFirstItem(gameId('rs:steel_studs'));
        player.giveItem(piece.product);
        player.skills.addExp('crafting', piece.xp);
        player.sendMessage(piece.message);
    };

const pair = (a: string, b: string) => ({ item1: gameId(a), item2: gameId(b) });

export default {
    pluginId: 'rs:crafting',
    hooks: [
        { type: 'item_on_item', items: data.gems.map(gem => pair('rs:chisel', gem.uncut)), handler: chiselGem } as ItemOnItemActionHook,
        ...data.battlestaves.map(
            staff =>
                ({ type: 'item_on_item', items: [pair('rs:battlestaff', staff.orb)], handler: battlestaff(staff) }) as ItemOnItemActionHook,
        ),
        ...data.stringing.map(
            piece =>
                ({
                    type: 'item_on_item',
                    items: [pair(stringFor(piece), piece.unstrung)],
                    handler: stringIt(piece),
                }) as ItemOnItemActionHook,
        ),
        ...data.studded.map(
            piece =>
                ({ type: 'item_on_item', items: [pair('rs:steel_studs', piece.leather)], handler: stud(piece) }) as ItemOnItemActionHook,
        ),
        ...WATER.map(
            ([water, emptied]) =>
                ({ type: 'item_on_item', items: [pair('rs:clay', water)], handler: softenClay(water, emptied) }) as ItemOnItemActionHook,
        ),
        { type: 'item_on_object', objectIds: data.wheels, itemIds: ['rs:soft_clay', 'rs:clay'], walkTo: true, handler: onWheel },
        { type: 'object_interaction', objectIds: data.ovens, options: ['fire'], walkTo: true, handler: fireOption },
        { type: 'item_on_object', objectIds: data.ovens, itemIds: data.pottery.map(piece => piece.unfired), walkTo: true, handler: inOven },
    ],
} as ContentPlugin;
