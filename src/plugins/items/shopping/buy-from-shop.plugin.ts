import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { findItem, findShop, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Item } from '@engine/world/items/item';
import type { ItemContainer } from '@engine/world/items/item-container';
import { getItemFromContainer } from '@engine/world/items/item-container';
import { logger } from '@runejs/common';

function removeCoins(inventory: ItemContainer, coinsIndex: number, cost: number): void {
    const coins = inventory.items[coinsIndex];

    if (!coins) {
        logger.error(`Could not find coins in inventory at slot ${coinsIndex} while trying to remove coins`);
        return;
    }

    const amountAfterPurchase = coins.amount - cost;
    inventory.set(coinsIndex, { itemId: gameId('rs:coins'), amount: amountAfterPurchase });
}

export const handler: itemInteractionActionHandler = details => {
    const { player, itemId, itemSlot, widgetId, option } = details;

    if (!player.interfaceState.findWidget(widgetId)) {
        return;
    }

    const openedShopKey = player.metadata.lastOpenedShopKey;
    if (!openedShopKey) {
        return;
    }

    const shop = findShop(openedShopKey);
    if (!shop) {
        return;
    }

    const shopContainer = shop.container;
    const shopItem = getItemFromContainer(itemId, itemSlot, shopContainer);

    if (!shopItem) {
        // The specified item was not found in the specified slot.
        return;
    }

    if (shopItem.amount <= 0) {
        // Out of stock
        return;
    }

    const buyAmounts = {
        'buy-1': 1,
        'buy-5': 5,
        'buy-10': 10,
    };
    let buyAmount = buyAmounts[option];
    if (shopItem.amount < buyAmount) {
        buyAmount = shopItem.amount;
    }

    const buyItem = findItem(itemId);
    if (!buyItem) {
        logger.error(`Could not find cache item for item id ${itemId} in shop ${openedShopKey}`);
        return;
    }
    const buyItemValue = shop.getBuyFromShopPrice(buyItem);
    if (buyItemValue <= 0) {
        // Not for sale here; never a free or paying purchase
        return;
    }
    let buyCost = buyAmount * buyItemValue;
    const coinsIndex = player.hasCoins(buyCost);

    if (coinsIndex === -1) {
        player.sendMessage(`You don't have enough coins.`);
        return;
    }

    const inventory = player.inventory;

    if (buyItem.stackable) {
        const inventoryStackSlot = inventory.items.findIndex(item => item !== null && item.itemId === itemId);

        if (inventoryStackSlot === -1) {
            const openSlot = inventory.getFirstOpenSlot();
            if (openSlot === -1) {
                player.sendMessage(`You don't have enough space in your inventory.`);
                return;
            }
            shopContainer.set(itemSlot, { itemId, amount: shopItem.amount - buyAmount });
            removeCoins(inventory, coinsIndex, buyCost);
            inventory.set(openSlot, { itemId, amount: buyAmount });
        } else {
            const inventoryItem = inventory.items[inventoryStackSlot];

            if (!inventoryItem) {
                logger.error(
                    `Coult not find inventory item at slot ${inventoryStackSlot} for player ${player.username} while trying to stack`,
                );
                return;
            }

            if (inventoryItem.amount + buyAmount >= 2147483647) {
                player.sendMessage(`You don't have enough space in your inventory.`);
                return;
            }

            shopContainer.set(itemSlot, { itemId, amount: shopItem.amount - buyAmount });
            removeCoins(inventory, coinsIndex, buyCost);

            const item: Item = {
                itemId,
                amount: inventoryItem.amount + buyAmount,
            };

            inventory.set(inventoryStackSlot, item);
        }
    } else {
        let bought = 0;

        for (let i = 0; i < buyAmount; i++) {
            if (inventory.add({ itemId, amount: 1 }) !== null) {
                bought++;
            } else {
                break;
            }
        }

        if (bought !== buyAmount) {
            player.sendMessage(`You don't have enough space in your inventory.`);
        }

        shopContainer.set(itemSlot, { itemId, amount: shopItem.amount - bought });
        buyCost = bought * buyItemValue;
        removeCoins(inventory, coinsIndex, buyCost);
    }

    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.shop, itemSlot, shopContainer.items[itemSlot]);
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.shopPlayerInventory, inventory);
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, inventory);
};

export default {
    pluginId: 'rs:shop_buy',
    hooks: [
        {
            type: 'item_interaction',
            widgets: widgets.shop,
            options: ['buy-1', 'buy-5', 'buy-10'],
            handler,
            cancelOtherActions: false,
        },
    ],
};
