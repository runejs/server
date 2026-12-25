import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setVarbit } from '@engine/util/varbits';
import { amountOptions, withItemAmount } from '@engine/world/actor/player/item-amount';
import type { Player } from '@engine/world/actor/player/player';
import { ItemContainer } from '@engine/world/items/item-container';
import { farmOf } from './acts';
import {
    MAGIC_SECATEURS_VARBIT,
    SHELVES,
    type Shed,
    type ShelfName,
    countOf,
    isTool,
    kept,
    puts,
    roomFor,
    shelfOf,
    takesOut,
} from './shed';

/**
 * The Tool Leprechaun's "Exchange": his shed on the screen, and what the player carries of its kind beside it. Both windows are the cache's
 * (125 and 126), which count by themselves; OSRS opens the same two (recording 1858).
 *
 * UNVERIFIED (MR-80): what is said to one whose tool has its place taken. His talk is not here yet.
 */
const LEPRECHAUNS = ['rs:tool_leprechaun', 'rs:tool_leprechaun:4965'];
const SHED = 125;
const PACK = 126;
/** How the windows lay them out: the tools, and the buckets and composts. */
const TOOLS: ShelfName[] = ['rake', 'dibber', 'spade', 'secateurs', 'can', 'trowel'];
const STACKS: ShelfName[] = ['buckets', 'compost', 'supercompost'];
const GRIDS: { shed: number; pack: number; shelves: ShelfName[] }[] = [
    { shed: 67, pack: 0, shelves: TOOLS },
    { shed: 68, pack: 1, shelves: STACKS },
];

const shedOf = (player: Player): Shed => {
    const farm = farmOf(player);
    farm.shed ??= {};
    return farm.shed;
};

/** The first of the shelf's things that the player carries. */
const carried = (player: Player, name: ShelfName): string | undefined =>
    SHELVES[name].items.find(item => player.inventory.has(gameId(item)));

const shows = (player: Player): void => {
    const shed = shedOf(player);
    const { outgoingPackets } = player;
    for (const [name, { varbit }] of Object.entries(SHELVES)) {
        setVarbit(player, varbit, countOf(shed, name as ShelfName));
    }
    setVarbit(player, MAGIC_SECATEURS_VARBIT, kept(shed, 'secateurs')?.item === 'rs:magic_secateurs' ? 1 : 0);
    const draw = (widgetId: number, containerId: number, items: (string | undefined)[]): void => {
        const grid = new ItemContainer(items.length);
        // One of each: the number is written beside it
        grid.setAll(
            items.map(item => (item === undefined ? null : { itemId: gameId(item), amount: 1 })),
            false,
        );
        outgoingPackets.sendUpdateAllWidgetItems({ widgetId, containerId }, grid);
    };
    for (const { shed: inShed, pack, shelves } of GRIDS) {
        draw(
            SHED,
            inShed,
            shelves.map(name => kept(shed, name)?.item),
        );
        draw(
            PACK,
            pack,
            shelves.map(name => carried(player, name)),
        );
    }
};

const opens = ({ player }: { player: Player }): void => {
    player.interfaceState.openWidget(SHED, { slot: 'screen', multi: true });
    player.interfaceState.openWidget(PACK, { slot: 'tabarea', multi: true });
    shows(player);
};

const isOpen = (player: Player): boolean => player.interfaceState.widgetOpen('screen', SHED);

const stores = (player: Player, itemId: number, amount: number): void => {
    const item = findItem(itemId)!.key;
    const name = shelfOf(item);
    if (!isOpen(player) || !name) {
        return;
    }
    const shed = shedOf(player);
    const goes = Math.min(amount, roomFor(shed, name), player.inventory.amount(itemId));
    if (goes <= 0) {
        player.sendMessage(
            isTool(name) ? 'There is one of those in the shed already.' : 'There is no room in the shed for any more of those.',
        );
        return;
    }
    for (let gone = 0; gone < goes; gone++) {
        player.removeFirstItem(itemId);
    }
    puts(shed, item, goes);
    shows(player);
};

const takesBack = (player: Player, itemId: number, amount: number): void => {
    const name = shelfOf(findItem(itemId)!.key);
    const shed = shedOf(player);
    const has = name && kept(shed, name);
    if (!isOpen(player) || !has || gameId(has.item) !== itemId) {
        return;
    }
    const comes = Math.min(amount, has.amount, player.inventory.getOpenSlotCount());
    if (comes === 0) {
        player.sendMessage("You don't have enough inventory space to do that.");
        return;
    }
    for (let come = 0; come < comes; come++) {
        player.giveItem(itemId);
    }
    takesOut(shed, name, comes);
    shows(player);
};

const moves =
    (how: (player: Player, itemId: number, amount: number) => void) =>
    ({ player, itemId, option }: ItemInteractionAction): void =>
        option.includes('-') ? withItemAmount(player, option, amount => how(player, itemId, amount)) : how(player, itemId, 1);

export default {
    pluginId: 'rs:tool_leprechaun',
    hooks: [
        { type: 'npc_interaction', npcs: LEPRECHAUNS, options: 'exchange', walkTo: true, handler: opens },
        ...[
            { widgetId: SHED, of: 'shed' as const, verb: 'remove', how: takesBack },
            { widgetId: PACK, of: 'pack' as const, verb: 'store', how: stores },
        ].map(({ widgetId, of, verb, how }) => ({
            type: 'item_interaction' as const,
            widgets: GRIDS.map(grid => ({ widgetId, containerId: grid[of] })),
            options: [verb, ...amountOptions(verb)],
            handler: moves(how),
        })),
    ],
} satisfies ContentPlugin;
