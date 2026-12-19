import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findItem, findShop, widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { PLANK_TYPES, type PlankType, QUANTITIES, planksMakeable } from './sawmill.constants';

/**
 * The sawmill operator at the Varrock lumber yard: logs in, planks out, for a fee per plank. "Buy-plank" goes
 * straight to the choice of wood and how many; "Talk-to" explains the trade.
 */

const COINS = 'rs:coins';

const held = (player: Player, itemId: number): number =>
    player.inventory.items.reduce((sum, item) => (item && item.itemId === itemId ? sum + item.amount : sum), 0);

const takeCoins = (player: Player, coinsId: number, amount: number): void => {
    const index = player.inventory.findIndex(coinsId);
    const stack = player.inventory.items[index];
    if (!stack) {
        return;
    }
    player.inventory.remove(index);
    if (stack.amount > amount) {
        player.inventory.add({ itemId: coinsId, amount: stack.amount - amount });
    }
};

const takeLogs = (player: Player, logsId: number, count: number): void => {
    for (let i = 0; i < count; i++) {
        player.inventory.removeFirst(logsId);
    }
};

/**
 * Cuts as many planks as asked, the logs held and the coins stretch to, and says how it went.
 */
const cutPlanks = (player: Player, type: PlankType, wanted: number): void => {
    const logs = findItem(type.logs);
    const plank = findItem(type.plank);
    const coins = findItem(COINS);
    if (!logs || !plank || !coins) {
        return;
    }

    const logsHeld = held(player, logs.gameId);
    const coinsHeld = held(player, coins.gameId);
    if (logsHeld === 0) {
        player.sendMessage(`You don't have any ${logs.name.toLowerCase()} for me to cut.`);
        return;
    }
    if (coinsHeld < type.price) {
        player.sendMessage(`You need ${type.price} coins for each ${plank.name.toLowerCase()}.`);
        return;
    }

    const count = planksMakeable(wanted, logsHeld, coinsHeld, type.price);
    takeLogs(player, logs.gameId, count);
    takeCoins(player, coins.gameId, count * type.price);
    for (let i = 0; i < count; i++) {
        player.inventory.add(plank.gameId);
    }
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    player.sendMessage(
        `The sawmill operator cuts ${count} ${count === 1 ? plank.name.toLowerCase() : `${plank.name.toLowerCase()}s`} for ${count * type.price} coins.`,
    );
};

/**
 * The dialogue engine reads a function's parameter name to know what it is: an `options =>` function yields the
 * label-then-branch pairs of a choice. These build those choices for a wood and for how many.
 */
const quantityMenu = (player: Player, type: PlankType) => (options: unknown) =>
    [...QUANTITIES, 'All'].flatMap(quantity => [
        String(quantity),
        [execute(() => cutPlanks(player, type, quantity === 'All' ? Number.MAX_SAFE_INTEGER : Number(quantity)))],
    ]);

const woodMenu = (player: Player) => (options: unknown) =>
    PLANK_TYPES.flatMap(type => [`${type.name} (${type.price} coins each)`, [quantityMenu(player, type)]]);

const buyPlank: npcInteractionActionHandler = ({ player, npc }) => {
    dialogue([player, { npc, key: 'sawmill' }], [woodMenu(player)]);
};

const talkTo: npcInteractionActionHandler = ({ player, npc }) => {
    dialogue(
        [player, { npc, key: 'sawmill' }],
        [
            sawmill => [
                Emote.GENERIC,
                `Bring me logs and coins, and I'll cut you planks: ${PLANK_TYPES.map(type => `${type.name.toLowerCase()} for ${type.price}`).join(', ')} each.`,
            ],
            options => [
                `Cut me some planks.`,
                [player => [Emote.HAPPY, `Cut me some planks.`], woodMenu(player)],
                `Not right now.`,
                [player => [Emote.GENERIC, `Not right now.`]],
            ],
        ],
    );
};

export default {
    pluginId: 'rs:varrock_sawmill_operator',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:sawmill_operator', options: 'talk-to', walkTo: true, handler: talkTo },
        { type: 'npc_interaction', npcs: 'rs:sawmill_operator', options: 'buy-plank', walkTo: true, handler: buyPlank },
        // His fourth option, the Construction supplies shop (OSRS, marked in its data)
        {
            type: 'npc_interaction',
            npcs: 'rs:sawmill_operator',
            options: 'trade',
            walkTo: true,
            handler: ({ player }) => findShop('rs:construction_supplies')?.open(player),
        },
    ],
} as ContentPlugin;
