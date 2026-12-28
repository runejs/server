import { PASS } from '@engine/action/hook/action-hook';
import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { ItemInteractionAction, itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { MAX_STACK, amountOptions, withItemAmount } from '@engine/world/actor/player/item-amount';
import type { Player } from '@engine/world/actor/player/player';
import { objectIds } from '@engine/world/config/object-ids';
import { widgetScripts } from '@engine/world/config/widget';
import type { Item } from '@engine/world/items/item';
import { cleanData, fromNote, sameData, toNote } from '@engine/world/items/item';
import type { ItemContainer } from '@engine/world/items/item-container';
import { Position } from '@engine/world/position';
import { staysWithPlayer } from '@plugins/items/item-rules';
import { Mood } from '@plugins/quests/mesanim';
import { logger } from '@runejs/common';
import { openBankPastPin, openPinSettings } from './bank-pin-screens';

const buttonIds: number[] = [
    92, // as note
    93, // as item
    98, // swap
    99, // insert
];

/** Opens the player's bank, once they have entered their PIN if they have one. */
export const openBankInterface: objectInteractionActionHandler = ({ player }) => openBankPastPin(player, () => showBank(player));

const showBank = (player: Player): void => {
    player.interfaceState.openWidget(widgets.bank.screenWidget.widgetId, {
        slot: 'screen',
        multi: true,
    });
    player.interfaceState.openWidget(widgets.bank.tabWidget.widgetId, {
        slot: 'tabarea',
        multi: true,
    });

    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.bank.tabWidget, player.inventory);
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.bank.screenWidget, player.bank);
    player.outgoingPackets.updateClientConfig(widgetScripts.bankInsertMode, player.settings.bankInsertMode);
    player.outgoingPackets.updateClientConfig(widgetScripts.bankWithdrawNoteMode, player.settings.bankWithdrawNoteMode);
};

/** Passes when the bank is not open: the pack beside it is the one beside the Party Drop Chest, too. */
export const depositItem: itemInteractionActionHandler = details => {
    const isOpen = (): boolean => !!details.player.interfaceState.findWidget(widgets.bank.screenWidget.widgetId);
    if (!isOpen()) {
        return PASS;
    }
    withItemAmount(details.player, details.option, amount => {
        // An amount typed may come after it was closed
        if (isOpen()) {
            depositToBank(details, amount);
            updateBankingInterface(details.player);
        }
    });
};

/** Moves up to `amount` of the clicked item from the inventory to the bank: from the bank's screen or a deposit box. */
export const depositToBank = (details: ItemInteractionAction, amount: number): void => {
    // Check if the player has the item
    if (!details.player.hasItemInInventory(details.itemId) || staysWithPlayer(details.player, details.itemId)) {
        return;
    }

    let itemIdToAdd: number = details.itemId;
    const fromNoteId: number = fromNote(details.itemId);
    if (fromNoteId > -1) {
        itemIdToAdd = fromNoteId;
    }

    const playerInventory = details.player.inventory;
    const playerBank = details.player.bank;

    // A stack that carries data (a Barrows piece's durability) is deposited as itself, with the stacks that carry
    // the same data; never mixed with others of its id, never noted.
    const clicked = playerInventory.items[details.itemSlot];
    if (clicked?.itemId === details.itemId && cleanData(clicked.data)) {
        moveSameStacks(playerInventory, playerBank, clicked, amount, details.player);
        return;
    }

    const held = playerInventory.items.reduce((sum, item) => sum + (isPlain(item, details.itemId) ? item!.amount : 0), 0);
    const countToRemove = Math.min(amount, held);
    if (countToRemove < 1) {
        return;
    }

    if (!playerBank.canFit({ itemId: itemIdToAdd, amount: countToRemove }, true)) {
        details.player.sendMessage(BANK_FULL);
        return;
    }

    const itemToAdd: Item = {
        itemId: itemIdToAdd,
        amount: removeFromContainer(playerInventory, details.itemId, countToRemove),
    };

    playerBank.addStacking(itemToAdd);
};

/**
 * What the bank says when not everything asked for fits; what does fit is moved. All three are read off videos of
 * 2006: a full pack, Zv7Wh3TIDOc at 0:25 (21 October), which also has the second; too many for the slots left,
 * HnEZFSGbYqM at 1:17 (23 September); a stack past its most, 8vNeG5bHg0Q at 7:23 (uploaded 6 December).
 */
const PACK_FULL = "You don't have enough inventory space.";
const TOO_MANY = "You don't have enough inventory space to withdraw that many.";
const STACK_TOO_BIG = "You're not going to be able to carry all that!";
/** A member's full bank: video 2g24mbejmdA, 3 October 2006, at 1:56 (FD-11). */
const BANK_FULL = "You don't have enough space in your bank account.";

/** How many of an item an inventory still takes. */
const roomFor = (inventory: ItemContainer, itemId: number, stackable: boolean): number => {
    if (!stackable) {
        return inventory.getOpenSlotCount();
    }
    const stack = inventory.items[inventory.findIndex(itemId)];
    if (stack) {
        return MAX_STACK - stack.amount;
    }
    return inventory.hasSpace() ? MAX_STACK : 0;
};

export const withdrawItem: itemInteractionActionHandler = details =>
    withItemAmount(details.player, details.option, amount => withdraw(details, amount));

const withdraw = (details: ItemInteractionAction, amount: number): void => {
    // Check if player might be spawning widget client-side
    if (!details.player.interfaceState.findWidget(widgets.bank.screenWidget.widgetId)) {
        return;
    }
    // Check if the player has the item
    if (!details.player.hasItemInBank(details.itemId)) {
        return;
    }

    let itemIdToAdd: number = details.itemId;
    let stackable: boolean = details.itemDetails.stackable;
    const clickedStack = details.player.bank.items[details.itemSlot];
    const clickedHasData = clickedStack?.itemId === details.itemId && cleanData(clickedStack.data) !== undefined;
    if (details.player.settings.bankWithdrawNoteMode && !clickedHasData) {
        const toNoteId: number = toNote(details.itemId);
        if (toNoteId > -1) {
            itemIdToAdd = toNoteId;
            stackable = true;
        } else {
            details.player.sendMessage('This item can not be withdrawn as a note.');
        }
    }

    const playerBank = details.player.bank;
    const playerInventory = details.player.inventory;

    const clicked = playerBank.items[details.itemSlot];
    if (clicked?.itemId === details.itemId && cleanData(clicked.data)) {
        if (details.player.settings.bankWithdrawNoteMode) {
            details.player.sendMessage('This item can not be withdrawn as a note.');
        }
        moveSameStacks(playerBank, playerInventory, clicked, amount, details.player);
        updateBankingInterface(details.player);
        return;
    }

    const itemInBank = playerBank.items.find(item => isPlain(item, details.itemId));

    if (!itemInBank) {
        logger.error(`Container item was not present, for item id ${details.itemId} in bank, while trying to withdraw`);
        return;
    }

    const wanted = Math.min(amount, itemInBank.amount);
    const countToRemove = Math.min(wanted, roomFor(playerInventory, itemIdToAdd, stackable));
    if (countToRemove < wanted) {
        if (!playerInventory.hasSpace()) {
            details.player.sendMessage(PACK_FULL);
            return;
        }
        details.player.sendMessage(stackable ? STACK_TOO_BIG : TOO_MANY);
    }

    const itemToAdd: Item = {
        itemId: itemIdToAdd,
        amount: removeFromContainer(playerBank, details.itemId, countToRemove),
    };

    if (stackable) {
        playerInventory.add({ itemId: itemToAdd.itemId, amount: itemToAdd.amount });
    } else {
        for (let count = 0; count < itemToAdd.amount; count++) {
            playerInventory.add({ itemId: itemToAdd.itemId, amount: 1 });
        }
    }

    updateBankingInterface(details.player);
};

/**
 * Moves up to `count` of a stack that carries data, and of the stacks carrying the same, from one container
 * to the other. Into the bank they stack; into the pack each takes a slot, as items with data never stack there.
 */
const moveSameStacks = (from: ItemContainer, to: ItemContainer, like: Item, count: number, player: Player): void => {
    let left = count;
    const toBank = to === player.bank;
    for (let slot = 0; slot < from.size && left > 0; slot++) {
        const stack = from.items[slot];
        if (!stack || stack.itemId !== like.itemId || !sameData(stack.data, like.data)) {
            continue;
        }
        while (stack.amount > 0 && left > 0) {
            const taken = toBank ? Math.min(stack.amount, left) : 1;
            const moved = toBank ? to.addStacking({ ...stack, amount: taken }) : to.add({ ...stack, amount: taken });
            if (!moved) {
                player.sendMessage(toBank ? BANK_FULL : left === count ? PACK_FULL : TOO_MANY);
                return;
            }
            stack.amount -= taken;
            left -= taken;
        }
        if (stack.amount === 0) {
            from.remove(slot);
        }
    }
};

export const updateBankingInterface = (player: Player) => {
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.bank.tabWidget, player.inventory);
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.bank.screenWidget, player.bank);
};

/** Of this id, and without data: one with a charge used is not taken for a new one. */
const isPlain = (item: Item | null, itemId: number): boolean => item?.itemId === itemId && !cleanData(item.data);

/**
 * Removes an item from a container (e.g. bank or inventory), of those without data, and returns the amount of items it removed.
 * @param from - The container to remove from
 * @param itemId - The item to remove
 * @param amount - The amount to remove
 * @returns The amount of items it removed
 */
export const removeFromContainer = (from: ItemContainer, itemId: number, amount: number) => {
    let resultingAmount = 0;
    let removeAmount = amount;

    while (removeAmount > 0) {
        const containerIndex = from.items.findIndex(item => isPlain(item, itemId));
        const containerItem = from.items[containerIndex];
        if (!containerItem) {
            break;
        }

        if (removeAmount >= containerItem.amount) {
            resultingAmount += containerItem.amount;
            removeAmount -= containerItem.amount;
            from.remove(containerIndex);
        } else {
            resultingAmount += removeAmount;
            containerItem.amount -= removeAmount;
            removeAmount = 0;
        }
    }

    return resultingAmount;
};

export const btnAction: buttonActionHandler = details => {
    const { player, buttonId } = details;
    player.settingChanged(buttonId);

    const settingsMappings = {
        92: { setting: 'bankWithdrawNoteMode', value: 1 },
        93: { setting: 'bankWithdrawNoteMode', value: 0 },
        98: { setting: 'bankInsertMode', value: 0 },
        99: { setting: 'bankInsertMode', value: 1 },
    };
    if (!settingsMappings[buttonId]) {
        return;
    }

    const config = settingsMappings[buttonId];
    player.settings[config.setting] = config.value;
};

/**
 * A banker's welcome, at a booth or face to face: Lost City 377's talk_to_banker, which names the Bank of RuneScape
 * as it was called then (OSRS has since renamed it the Bank of Gielinor and added collecting items and buying space).
 */
const bankerTalk = async (player: Player, banker: { npc: Npc; key: 'banker' }): Promise<'bank' | 'pin' | null> => {
    let choice: 'bank' | 'pin' | null = null;
    await dialogue(
        // Over the counter: they look at the player from where they stand (Lost City 377's ~chatnpcrange)
        [player, { ...banker, minds: 'any' }],
        [
            banker => [Mood.quiz, `Good day, how may I help you?`],
            options => [
                `I'd like to access my bank account, please.`,
                [
                    player => [Mood.quiz, `I'd like to access my bank account, please.`],
                    execute(() => {
                        choice = 'bank';
                    }),
                ],
                `I'd like to check my PIN settings.`,
                [
                    execute(() => {
                        choice = 'pin';
                    }),
                ],
                `What is this place?`,
                [
                    player => [Mood.neutral, `What is this place?`],
                    banker => [Mood.happy, `This is a branch of the Bank of RuneScape. We have branches in many towns.`],
                    options => [
                        `And what do you do?`,
                        [
                            player => [Mood.quiz, `And what do you do?`],
                            banker => [
                                Mood.happy,
                                `We will look after your items and money for you. Leave your valuables with us if you want to keep them safe.`,
                            ],
                        ],
                        `Didn't you used to be called the Bank of Varrock?`,
                        [
                            player => [Mood.quiz, `Didn't you used to be called the Bank of Varrock?`],
                            banker => [
                                Mood.neutral,
                                `Yes we did, but people kept on coming into our branches outside of Varrock and telling us that our signs were wrong. They acted as if we didn't know what town we were in or something.`,
                            ],
                        ],
                    ],
                ],
            ],
        ],
    );
    return choice;
};

/** Talk-to on a banker: the same welcome, from the banker. */
export const talkToBanker = async ({ player, npc }: { player: Player; npc: Npc }): Promise<void> => {
    const choice = await bankerTalk(player, { npc, key: 'banker' });
    if (choice === 'bank') {
        openBankInterface({ player } as Parameters<typeof openBankInterface>[0]);
    } else if (choice === 'pin') {
        openPinSettings(player);
    }
};

/** A banker is spoken to from two tiles away, with the booth between (Lost City 377's banker.rs2). */
export const ACROSS_THE_BOOTH = 2;

/**
 * Every Banker the cache gives Talk-to, by id, and the Gnome banker (166), whom Lost City 377 files with them
 * (category bank_teller, banker.rs2's talk_to_banker); and Nardah's, whom it has not, with the same welcome (OSRS's
 * Transcript:Nardah Banker).
 */
const BANKERS = [
    'rs:gnome_banker',
    'rs:banker',
    'rs:banker:495',
    'rs:banker:496',
    'rs:banker:497',
    'rs:banker:498',
    'rs:banker:499',
    'rs:banker:953',
    'rs:banker:1036',
    'rs:banker:1360',
    'rs:banker:2163',
    'rs:banker:2164',
    'rs:banker:2354',
    'rs:banker:2355',
    'rs:banker:2568',
    'rs:banker:2569',
    'rs:banker:2570',
    'rs:banker:3198',
    'rs:banker:3199',
    'rs:nardah_banker',
];

type BankerTalk = (action: NpcInteractionAction) => void | Promise<void>;
/** Who may stand behind a booth, and how each speaks: a banker with a talk of their own brings it with {@link standsBehindBooth}. */
const behindBooths = new Map<string, BankerTalk>(BANKERS.map(key => [key, talkToBanker]));
export const standsBehindBooth = (key: string, talk: BankerTalk): void => {
    behindBooths.set(key, talk);
};

/**
 * A booth that is used has the banker behind it speak, the nearest within two tiles of it; with none there the bank opens at once (Lost City 377's
 * bank_booth.rs2). Used quickly it always does.
 *
 * UNVERIFIED (BB-1): that a banker with a talk of their own (Port Phasmatys' ghost, the Warriors' Guild's Jade) has it here too, as Lost City has neither. A
 * film or recording of one of their booths used would settle it.
 */
const useBankBoothAction: objectInteractionActionHandler = async details => {
    const { player, object } = details;
    // On the player's floor: some booths stand a level up in the map and are seen on the ground (Canifis)
    const booth = new Position(object.x, object.y, player.position.level);
    const away = ({ position }: Npc): number => Math.max(Math.abs(position.x - booth.x), Math.abs(position.y - booth.y));
    const [npc] = activeWorld
        .findNearbyNpcs(booth, ACROSS_THE_BOOTH * 2 + 1, player.instance.instanceId)
        .filter(({ key }) => behindBooths.has(key))
        .sort((one, other) => away(one) - away(other));
    if (!npc) {
        await openBankInterface(details);
        return;
    }
    await behindBooths.get(npc.key)!({ player, npc, position: npc.position, option: 'talk-to' });
};

export default {
    pluginId: 'rs:banking',
    hooks: [
        // The bankers' Talk-to, heard after any quest that speaks through one, and after Tutorial Island's own banker's
        {
            type: 'npc_interaction',
            npcs: BANKERS,
            options: 'talk-to',
            walkTo: true,
            priority: -21,
            mayPass: true,
            approachRange: ACROSS_THE_BOOTH,
            handler: talkToBanker,
        },
        // Any NPC that offers Bank (the bankers, Fadli, Arnold Lydspor) opens it: nothing answered that option before
        {
            type: 'npc_interaction',
            options: 'bank',
            walkTo: true,
            approachRange: ACROSS_THE_BOOTH,
            handler: ({ player }) => openBankInterface({ player } as Parameters<typeof openBankInterface>[0]),
        },
        {
            type: 'object_interaction',
            objectIds: objectIds.bankBooth,
            options: ['use'],
            walkTo: true,
            handler: useBankBoothAction,
        },
        {
            type: 'object_interaction',
            objectIds: objectIds.bankChest,
            options: ['use'],
            walkTo: true,
            handler: openBankInterface,
        },
        // The Duel Arena's hospital has one that is opened first, as any chest is (Lost City 377's misc_locs.rs2)
        {
            type: 'object_interaction',
            objectIds: 'rs:object/3194',
            options: ['bank'],
            walkTo: true,
            handler: openBankInterface,
        },
        {
            type: 'object_interaction',
            objectIds: objectIds.bankBooth,
            options: ['use-quickly'],
            walkTo: true,
            handler: openBankInterface,
        },
        {
            type: 'item_interaction',
            widgets: widgets.bank.tabWidget,
            options: amountOptions('deposit'),
            mayPass: true,
            handler: depositItem,
        },
        {
            type: 'item_interaction',
            widgets: widgets.bank.screenWidget,
            options: amountOptions('withdraw'),
            handler: withdrawItem,
        },
        {
            type: 'button',
            widgetId: widgets.bank.screenWidget.widgetId,
            buttonIds: buttonIds,
            handler: btnAction,
        },
    ],
};
