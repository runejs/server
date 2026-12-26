import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnItemAction, ItemOnItemActionHook } from '@engine/action/pipe/item-on-item.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import * as data from '../../../../data/config/herblore.json';
import * as potions from '../../../../data/config/potions.json';

/**
 * Herblore (data/config/herblore.json, from Lost City 377): identifying herbs (the 435's herbs are unidentified
 * "Herb"s), putting herbs into vials of water and secondaries into unfinished potions, grinding with a pestle and
 * mortar, combining doses of the same potion, and emptying a vial.
 */

const level = (player: Player): number => player.skills.getLevel('herblore');

const setSlot = (player: Player, slot: number, itemId: number): void => {
    player.inventory.set(slot, { itemId, amount: 1 });
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, { itemId, amount: 1 });
};

/**
 * Identify: the herb is named, at its level.
 *
 * UNVERIFIED (QE-3): that nothing asks for Druidic Ritual but the level, which its reward gives. A mature Greenman's ale lends the same
 * for a while. Lost City 377 has no check either, noting that early Old School, the game of 2007, had none; Jagex's manual of
 * 2 November 2006 (article 1936) says the quest must be done. A film of 2006-07 of somebody at Herblore 1 with a herb and such an ale
 * would settle it.
 */
const identify = ({ player, itemId, itemSlot }: ItemInteractionAction): void => {
    const herb = data.identify.find(each => gameId(each.herb) === itemId);
    if (!herb) {
        return;
    }
    if (level(player) < herb.level) {
        player.sendMessage('You cannot identify this herb.');
        player.sendMessage('You need a higher Herblore level.');
        return;
    }
    setSlot(player, itemSlot, gameId(herb.identified));
    player.sendMessage(herb.message);
    player.skills.addExp('herblore', herb.xp);
};

type Brew = (typeof data.brews)[number];

/** A herb into a vial of water, or a secondary into an unfinished potion. */
const brew =
    (recipe: Brew) =>
    ({ player }: ItemOnItemAction): void => {
        if (level(player) < recipe.level) {
            void player.sendMessage(`You need a Herblore level of at least ${recipe.level} to make this potion.`, true);
            return;
        }
        player.removeFirstItem(gameId(recipe.ingredient));
        player.removeFirstItem(gameId(recipe.solvent));
        player.giveItem(recipe.product);
        player.sendMessage(recipe.message);
        player.playAnimation(data.animations.mix);
        player.playSound(data.sound);
        player.skills.addExp('herblore', recipe.xp);
    };

/** A pestle and mortar on what it grinds. */
const grind =
    (grindable: (typeof data.grind)[number]) =>
    ({ player, usedItem, usedSlot, usedWithSlot }: ItemOnItemAction): void => {
        const slot = usedItem.itemId === gameId(grindable.item) ? usedSlot : usedWithSlot;
        const stack = player.inventory.items[slot];
        if (stack && stack.amount > 1) {
            // One of a stack, as karambwanji are: what it becomes wants a slot of its own
            if (player.inventory.isFull()) {
                player.sendMessage("You'll need to free up some inventory space before you can crush that.");
                return;
            }
            player.inventory.set(slot, { itemId: stack.itemId, amount: stack.amount - 1 });
            player.giveItem(grindable.product);
        } else {
            setSlot(player, slot, gameId(grindable.product));
        }
        player.sendMessage(grindable.message);
        player.playAnimation(data.animations.grind);
        player.playSound(data.sound);
    };

/** Every potion's doses, four down to one (data/config/potions.json), and those of what is not drunk. */
const doseLists = [
    ...Object.entries(potions)
        .filter(([key, value]) => key.startsWith('rs:') && Array.isArray((value as { doses?: number[] }).doses))
        .map(([, value]) => (value as { doses: number[] }).doses),
    ...data.pours.of.map(doses => doses.map(key => gameId(key))),
];
const EMPTY_VIAL = gameId('rs:vial');

/** Two of the same potion, neither full: one takes up to four doses, the other keeps the rest or empties. */
const combine =
    (doses: number[]) =>
    ({ player, usedItem, usedWithItem, usedSlot, usedWithSlot }: ItemOnItemAction): void => {
        const used = 4 - doses.indexOf(usedItem.itemId);
        const onto = 4 - doses.indexOf(usedWithItem.itemId);
        if (used === 4 || onto === 4) {
            player.sendMessage('Nothing interesting happens.');
            return;
        }
        const total = Math.min(used + onto, 4);
        const rest = used + onto - total;
        setSlot(player, usedWithSlot, doses[4 - total]);
        setSlot(player, usedSlot, rest > 0 ? doses[4 - rest] : EMPTY_VIAL);
        player.playSound('rs:sound/liquid');
        player.sendMessage(`You have combined the liquid into ${total} doses.`);
    };

const empty = ({ player, itemSlot }: ItemInteractionAction): void => {
    setSlot(player, itemSlot, EMPTY_VIAL);
    player.sendMessage('You empty the contents of the vial on the floor.');
};

const pair = (a: string | number, b: string | number) => ({
    item1: typeof a === 'number' ? a : gameId(a),
    item2: typeof b === 'number' ? b : gameId(b),
});

export default {
    pluginId: 'rs:herblore',
    hooks: [
        { type: 'item_interaction', itemIds: data.identify.map(herb => gameId(herb.herb)), options: 'identify', handler: identify },
        ...data.brews.map(
            recipe =>
                ({ type: 'item_on_item', items: [pair(recipe.ingredient, recipe.solvent)], handler: brew(recipe) }) as ItemOnItemActionHook,
        ),
        ...data.grind.map(
            grindable =>
                ({
                    type: 'item_on_item',
                    items: [pair('rs:pestle_and_mortar', grindable.item)],
                    handler: grind(grindable),
                }) as ItemOnItemActionHook,
        ),
        ...doseLists.map(
            doses =>
                ({
                    type: 'item_on_item',
                    items: doses.flatMap(a => doses.map(b => pair(a, b))),
                    handler: combine(doses),
                }) as ItemOnItemActionHook,
        ),
        { type: 'item_interaction', itemIds: doseLists.flat(), options: 'empty', handler: empty },
    ],
} as ContentPlugin;
