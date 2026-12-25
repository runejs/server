import type { ItemOnItemAction, ItemOnItemActionHook } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { itemSelectionDialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { furnacesToUse } from '@plugins/skills/smithing/furnaces';
import { take } from 'rxjs/operators';
import * as data from '../../../../data/config/crafting.json';
import { makeInBatches } from './batch';

/**
 * Crafting's leather and glass (data/config/crafting.json, from Lost City 377, on the 435's own screens): a needle on
 * leather opens the leather screen (154, Make 10, 5 or 1 of each piece), on dragon leather the three-piece chatbox, on
 * hard leather makes the body; a glassblowing pipe on molten glass opens the glassblowing screen (137, Make X, 10, 5
 * or 1); soda ash or a bucket of sand on a furnace makes molten glass.
 */

const level = (player: Player): number => player.skills.getLevel('crafting');
const nameOf = (key: string): string => findItem(gameId(key))?.name ?? key;
const wait = (player: Player, ticks: number) => player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });

type LeatherRow = (typeof data.leather.rows)[number];

/** Pieces made since the last reel of thread was used up: a reel goes every fifth piece (2004Scape's %thread_used). */
const threadUsed = new WeakMap<Player, number>();

const hasThread = (player: Player): boolean => {
    if (player.inventory.has(gameId('rs:thread'))) {
        return true;
    }
    void player.sendMessage('You need some thread to make anything out of leather.', true);
    return false;
};

/** One from a stack (thread comes in stacks). */
const takeOne = (player: Player, itemId: number): void => {
    const slot = player.inventory.findIndex(itemId);
    const stack = slot === -1 ? null : player.inventory.items[slot];
    if (!stack) {
        return;
    }
    if (stack.amount > 1) {
        player.inventory.set(slot, { itemId, amount: stack.amount - 1 });
    } else {
        player.inventory.remove(slot);
    }
};

/**
 * What a player with too little of the leather is told. Of dragon leather it is two lines, broken before the piece's name, as
 * "You make a green Dragonhide Body." has its capitals: video 1vY_uGOq6qM, 3 December 2006, at 0:42 and 0:28. Only the body
 * is on film; Lost City 377 has the same for the vambraces and chaps.
 */
export const tooLittleLeather = ({ name }: LeatherRow): string[] => {
    const piece = name.indexOf('Dragonhide');
    if (piece === -1) {
        return [`You don't have enough leather to make ${name}.`];
    }
    const start = name.slice(0, piece).trimEnd();
    return [`You don't have enough ${start.slice(start.lastIndexOf(' ') + 1)} Dragon Leather to make ${start}`, `${name.slice(piece)}.`];
};

/** Whether a piece of leather work can be made, saying why not (the level, the leather, the thread). */
const canSew = (player: Player, row: LeatherRow): boolean => {
    if (level(player) < row.level) {
        void player.sendMessage(`You need a Crafting level of ${row.level} to make ${row.name}.`, true);
        return false;
    }
    if (player.inventory.amount(gameId(row.leather)) < row.count) {
        for (const line of tooLittleLeather(row)) {
            player.sendMessage(line);
        }
        return false;
    }
    return hasThread(player);
};

/** One piece sewn; every fifth uses up a reel of thread, said after the piece (recorded, r235/cap3333 t1635). */
const sew = (player: Player, row: LeatherRow): boolean => {
    if (player.inventory.amount(gameId(row.leather)) < row.count || !player.inventory.has(gameId('rs:thread'))) {
        return false;
    }
    for (let each = 0; each < row.count; each++) {
        player.removeFirstItem(gameId(row.leather));
    }
    player.giveItem(row.product);
    player.skills.addExp('crafting', row.xp);
    player.sendMessage(`You make ${row.name}.`);
    const used = (threadUsed.get(player) ?? 0) + 1;
    if (used >= data.leather.threadEvery) {
        takeOne(player, gameId('rs:thread'));
        player.sendMessage('You use up one of your reels of thread.');
        threadUsed.set(player, 0);
    } else {
        threadUsed.set(player, used);
    }
    return true;
};

/**
 * When the needle is heard, in client cycles from the movement's start: where OSRS's cache hangs `stitching` on human_leather_crafting
 * (1249, frame 1). The 435's sequences carry no sounds, so the server sends it.
 *
 * UNVERIFIED (MT-63): that it was heard so in 2006. The sound is the 435's, made for this by its name; Lost City plays none. A film of
 * leather being sewn, with the game's own sound, would settle it.
 */
const STITCHING_DELAY = 4;

const sewMany = (player: Player, row: LeatherRow, amount: number): Promise<void> =>
    makeInBatches(player, amount, {
        ready: () => canSew(player, row),
        start: () => {
            player.playAnimation(data.leather.animation);
            player.playSound(data.sounds.stitching, 1, STITCHING_DELAY);
        },
        make: () => sew(player, row),
    });

const rowFor = (product: string): LeatherRow | undefined => data.leather.rows.find(row => row.product === product);

/** A needle on leather: the leather screen. */
const needleOnLeather = ({ player }: ItemOnItemAction): void => {
    if (hasThread(player)) {
        player.interfaceState.openWidget(data.leather.screen, { slot: 'screen' });
    }
};

/** A link on the leather screen: the piece it names, ten, five or one of them. */
const leatherLink = ({ player, childId }: { player: Player; childId: number }): void => {
    const { first, perItem, amounts } = data.leather.links;
    const index = Math.floor((childId - first) / perItem);
    const product = data.leather.items[index];
    if (product === undefined) {
        return;
    }
    player.interfaceState.closeAllSlots();
    const row = rowFor(product);
    if (row) {
        void sewMany(player, row, amounts[(childId - first) % perItem] as number);
    }
};

/** A needle on dragon leather or snakeskin: its pieces through the make chatbox. */
const needleOnDragonLeather = async ({ player, usedItem, usedWithItem }: ItemOnItemAction): Promise<void> => {
    const leatherId = usedItem.itemId === gameId('rs:needle') ? usedWithItem.itemId : usedItem.itemId;
    const rows = data.leather.rows.filter(row => gameId(row.leather) === leatherId);
    if (rows.length === 0 || !hasThread(player)) {
        return;
    }
    let chosen: { itemId: number; amount: number };
    try {
        chosen = await itemSelectionDialogue(
            player,
            'MAKING',
            rows.map(row => ({ itemId: gameId(row.product), itemName: nameOf(row.product) })),
        );
    } catch {
        return;
    }
    const row = rows.find(each => gameId(each.product) === chosen.itemId)!;
    await sewMany(player, row, chosen.amount);
};

/** A needle on hard leather: a hard leather body, one at a time (Lost City's craft_leather, as the rest). */
const needleOnHardLeather = ({ player }: ItemOnItemAction): void => {
    const row = data.leather.rows.find(each => each.leather === 'rs:hard_leather');
    if (row) {
        void sewMany(player, row, 1);
    }
};

type GlassPiece = (typeof data.glass.items)[number];

const askHowMany = (player: Player): Promise<number> =>
    new Promise<number>((resolve, reject) => {
        const answer = player.numericInputEvent.subscribe(number => {
            answer.unsubscribe();
            resolve(number);
        });
        player.interrupted$.pipe(take(1)).subscribe(() => {
            answer.unsubscribe();
            reject(new Error('cancelled'));
        });
        player.outgoingPackets.showNumberInputDialogue();
    });

const canBlow = (player: Player, piece: GlassPiece): boolean => {
    if (level(player) < piece.level) {
        player.sendMessage(`You need level ${piece.level} Crafting to make ${piece.name}.`);
        return false;
    }
    return player.inventory.has(gameId('rs:molten_glass'));
};

const blow = (player: Player, piece: GlassPiece): boolean => {
    if (!player.inventory.has(gameId('rs:molten_glass'))) {
        return false;
    }
    player.removeFirstItem(gameId('rs:molten_glass'));
    player.giveItem(piece.product);
    player.skills.addExp('crafting', piece.xp);
    player.sendMessage(`You make ${piece.name}.`);
    return true;
};

/** A pipe on molten glass: the glassblowing screen. */
const pipeOnGlass = ({ player }: ItemOnItemAction): void => {
    player.interfaceState.openWidget(data.glass.screen, { slot: 'screen' });
};

/** A link on the glassblowing screen: the piece, and X, ten, five or one. */
const glassLink = async ({ player, childId }: { player: Player; childId: number }): Promise<void> => {
    const { first, perItem, amounts } = data.glass.links;
    const piece = data.glass.items[Math.floor((childId - first) / perItem)];
    if (!piece) {
        return;
    }
    player.interfaceState.closeAllSlots();
    const asked = amounts[(childId - first) % perItem];
    let amount: number;
    try {
        amount = asked === 'X' ? await askHowMany(player) : (asked as number);
    } catch {
        return;
    }
    await makeInBatches(player, amount, {
        ready: () => canBlow(player, piece),
        start: () => {
            player.playAnimation(data.glass.animation);
            player.playSound(data.glass.sound.key, 1, data.glass.sound.delay);
        },
        make: () => blow(player, piece),
    });
};

/** Soda ash and a bucket of sand into molten glass at a furnace, the bucket kept. */
const smeltGlass = ({ player }: ItemOnObjectAction): void => {
    if (!player.inventory.has(gameId('rs:soda_ash')) || !player.inventory.has(gameId('rs:bucket_of_sand'))) {
        player.sendMessage('You need some soda ash and a bucket of sand to make glass.');
        return;
    }
    player.removeFirstItem(gameId('rs:bucket_of_sand'));
    player.giveItem('rs:bucket');
    player.removeFirstItem(gameId('rs:soda_ash'));
    player.giveItem('rs:molten_glass');
    player.playAnimation(data.glass.molten.animation);
    player.playSound(data.sounds.furnace);
    player.sendMessage('You heat the sand and soda ash in the furnace to make glass.');
    player.skills.addExp('crafting', data.glass.molten.xp);
};

const pair = (a: string, b: string) => ({ item1: gameId(a), item2: gameId(b) });
const linkRange = ({ first, perItem }: { first: number; perItem: number }, count: number): number[] =>
    Array.from({ length: count * perItem }, (_, offset) => first + offset);
/** The dragon leathers and snakeskin: every leather the rows use but plain and hard. */
const dragonLeathers = [...new Set(data.leather.rows.map(row => row.leather))].filter(
    key => key !== 'rs:leather' && key !== 'rs:hard_leather',
);

export default {
    pluginId: 'rs:crafting_leather_glass',
    hooks: [
        { type: 'item_on_item', items: [pair('rs:needle', 'rs:leather')], handler: needleOnLeather } as ItemOnItemActionHook,
        {
            type: 'widget_interaction',
            widgetIds: data.leather.screen,
            childIds: linkRange(data.leather.links, data.leather.items.length),
            handler: leatherLink,
        },
        // The 435 sends a link's click as a button or as an option on it, by how it is clicked
        {
            type: 'button',
            widgetId: data.leather.screen,
            buttonIds: linkRange(data.leather.links, data.leather.items.length),
            handler: ({ player, buttonId }: { player: Player; buttonId: number }) => leatherLink({ player, childId: buttonId }),
        },
        {
            type: 'item_on_item',
            items: dragonLeathers.map(key => pair('rs:needle', key)),
            handler: needleOnDragonLeather,
        } as ItemOnItemActionHook,
        { type: 'item_on_item', items: [pair('rs:needle', 'rs:hard_leather')], handler: needleOnHardLeather } as ItemOnItemActionHook,
        { type: 'item_on_item', items: [pair('rs:glassblowing_pipe', 'rs:molten_glass')], handler: pipeOnGlass } as ItemOnItemActionHook,
        {
            type: 'widget_interaction',
            widgetIds: data.glass.screen,
            childIds: linkRange(data.glass.links, data.glass.items.length),
            handler: glassLink,
        },
        // The 435 sends a link's click as a button or as an option on it, by how it is clicked
        {
            type: 'button',
            widgetId: data.glass.screen,
            buttonIds: linkRange(data.glass.links, data.glass.items.length),
            handler: ({ player, buttonId }: { player: Player; buttonId: number }) => glassLink({ player, childId: buttonId }),
        },
        {
            type: 'item_on_object',
            objectIds: furnacesToUse,
            itemIds: ['rs:soda_ash', 'rs:bucket_of_sand'],
            walkTo: true,
            handler: smeltGlass,
        },
    ],
} as ContentPlugin;
