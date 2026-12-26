import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import { itemFamilies, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

const COINS = 'rs:coins';

/** What a mender is asked, and answers, before anything is handed to them (the OSRS wiki's Transcript:Squire (Void Knights smith)). */
export const ASK_TO_MEND: DialogueTree = [
    player => [Mood.neutral, `Can you repair my items for me?`],
    mender => [Mood.neutral, `Of course I'll repair it, though the materials may cost you. Just hand me the item and I'll have a look.`],
];

/**
 * A worn Barrows piece handed to somebody who mends them, for what its lost points cost.
 *
 * UNVERIFIED (PC-2): the menu and the words, today's OSRS's; the price is late 2006's (item-families.json). What is said to one who can't pay
 * is Lost City 377's of Bob. A film of 2006 of a piece mended would settle them.
 */
export const mendWornItem: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const participants: Parameters<typeof dialogue>[0] = [player, { npc, key: 'mender' }];
    const slot = player.inventory.items.indexOf(item);
    const held = slot === -1 ? player.inventory.items.find(each => each?.itemId === item.itemId) : item;
    const cost = held ? itemFamilies.repairCost(held) : 0;
    if (!held || cost === 0) {
        await dialogue(participants, [mender => [Mood.neutral, `Sorry friend, but I can't do anything with that.`]]);
        return;
    }
    let agreed = false;
    await dialogue(participants, [
        options =>
            titled('What would you like to do?', [`Repair that item: ${cost} coins.`, [execute(() => (agreed = true))], 'Cancel.', []]),
    ]);
    const at = player.inventory.items.indexOf(held);
    if (!agreed || at === -1) {
        return;
    }
    const purse = player.inventory.findIndex(gameId(COINS));
    const coins = player.inventory.items[purse]?.amount ?? 0;
    if (coins < cost) {
        await dialogue(participants, [mender => [Mood.sad, `I'll need ${cost}gp to repair that.`]]);
        return;
    }
    player.inventory.set(purse, coins > cost ? { itemId: gameId(COINS), amount: coins - cost } : null);
    player.inventory.set(at, itemFamilies.repaired(held));
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    await dialogue(participants, [mender => [Mood.happy, `There you go, happy doing business with you!`]]);
};
