import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { oneOf } from './core/rewards';

/**
 * The Quiz Master's mystery box, which has one thing in it, each as likely.
 *
 * Zybez names nine of the twelve (14 August 2006: the cabbage, the platebody, the bucket, the flier, the boot and the runes; 10 January
 * 2007: the diamond and the scimitar too), RuneHQ the platebody. All twelve, and that they are as likely, are the OSRS wiki's, by how
 * it was until 2016, and so are the lines.
 *
 * UNVERIFIED (MR-55): the body rune, the onion, the casket and the 500 coins, and the lines, for 2006. A film of boxes being opened, or
 * a count of what came out, would settle it.
 */
const BOX = 'rs:mystery_box';

const worthless = (item: string, called: string) => ({ item, amount: 1, line: `${called}! Better luck next time!` });
const excellent = (item: string, called: string, amount = 1) => ({ item, amount, line: `${called}! Excellent!` });

export const CONTENTS = [
    excellent('rs:coins', '500 coins', 500),
    worthless('rs:cabbage', 'a cabbage'),
    excellent('rs:diamond', 'a diamond'),
    worthless('rs:bucket', 'a bucket'),
    worthless('rs:flier', 'a flyer'),
    worthless('rs:old_boot', 'a boot'),
    worthless('rs:body_rune', 'a body rune'),
    worthless('rs:onion', 'an onion'),
    excellent('rs:mithril_scimitar', 'a mithril scimitar'),
    excellent('rs:casket', 'a casket'),
    excellent('rs:steel_platebody', 'a steel plate'),
    excellent('rs:nature_rune', '20 nature runes', 20),
];

const open = ({ player, itemSlot }: ItemInteractionAction): void => {
    const { item, amount, line } = oneOf(CONTENTS);
    // The box's own slot is free for it
    player.removeItem(itemSlot);
    player.giveItem({ itemId: gameId(item), amount });
    player.sendMessage(`Inside the box you find ${line}`);
};

export default {
    pluginId: 'rs:mystery_box',
    hooks: [{ type: 'item_interaction', itemIds: BOX, options: 'open', handler: open }],
} satisfies ContentPlugin;
