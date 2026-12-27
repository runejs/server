import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { WidgetInteractionAction } from '@engine/action/pipe/widget-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { give, take } from '../by-hand';

/**
 * A knife on a lemon, orange, lime or pineapple: "Would you like to..." slice it or dice it (Lost City 377's cutting_fruit.rs2;
 * the box and its lines on film, 28 May 2007, YouTube cC26OwAULXM at 3:02 and 4:17). A pineapple is sliced into four rings.
 */
interface Fruit {
    sliced: string;
    diced: string;
    slices?: { amount: number; into: string };
}

const KNIFE = 'rs:knife';
const FRUIT: Record<string, Fruit> = {
    'rs:lemon': { sliced: 'rs:lemon_slices', diced: 'rs:lemon_chunks' },
    'rs:orange': { sliced: 'rs:orange_slices', diced: 'rs:orange_chunks' },
    'rs:lime': { sliced: 'rs:lime_slices', diced: 'rs:lime_chunks' },
    'rs:pineapple': { sliced: 'rs:pineapple_ring', diced: 'rs:pineapple_chunks', slices: { amount: 4, into: 'rings' } },
};

/** The box that offers two things by their pictures: its title, its raised pair of pictures and the words under them. */
const BOX = { widget: 140, title: 6, pictures: [7, 8], words: [4, 5] };
/** How large a picture is drawn, in percent of an item in the pack (Lost City's). */
const PICTURE_SIZE = 175;

export const askWithPictures = async (
    player: Player,
    title: string,
    choices: { item: string; words: string }[],
): Promise<number | null> => {
    player.outgoingPackets.updateWidgetString(BOX.widget, BOX.title, title);
    choices.forEach(({ item, words }, index) => {
        player.outgoingPackets.setItemOnWidget(BOX.widget, BOX.pictures[index], gameId(item), PICTURE_SIZE);
        player.outgoingPackets.updateWidgetString(BOX.widget, BOX.words[index], words);
    });
    player.interfaceState.openWidget(BOX.widget, { slot: 'chatbox', multi: true });
    // A choice closes the box with the child clicked; walking off or anything else closes it with none
    const { data } = await player.interfaceState.widgetClosed('chatbox');
    const choice = BOX.words.indexOf(data ?? -1);
    return choice === -1 ? null : choice;
};

const cut: itemOnItemActionHandler = async ({ player, usedItem, usedWithItem }) => {
    const fruit = [usedItem, usedWithItem].map(item => findItem(item.itemId)?.key ?? '').find(key => key in FRUIT);
    if (!fruit) {
        return;
    }
    const { sliced, diced, slices } = FRUIT[fruit];
    const name = findItem(fruit)!.name.toLowerCase();
    const choice = await askWithPictures(player, 'Would you like to...', [
        { item: sliced, words: `Slice the ${name}.` },
        { item: diced, words: `Dice the ${name}.` },
    ]);
    if (choice === null || !player.inventory.has(KNIFE) || !take(player, [fruit])) {
        return;
    }
    const [made, into, amount] = choice === 0 ? [sliced, slices?.into ?? 'slices', slices?.amount ?? 1] : [diced, 'chunks', 1];
    give(player, new Array<string>(amount).fill(made));
    player.sendMessage(`You cut the ${name} into ${into}.`);
};

const choose = ({ player, widgetId, childId }: WidgetInteractionAction): void =>
    player.interfaceState.closeWidget('chatbox', widgetId, childId);

export default {
    pluginId: 'rs:cut_fruit',
    hooks: [
        { type: 'item_on_item', items: Object.keys(FRUIT).map(fruit => ({ item1: KNIFE, item2: fruit })), handler: cut },
        { type: 'widget_interaction', widgetIds: BOX.widget, childIds: BOX.words, handler: choose, cancelActions: false },
    ],
} as ContentPlugin;
