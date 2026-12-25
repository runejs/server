import type { ButtonAction } from '@engine/action/pipe/button.action';
import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { box, give, take } from '../by-hand';
import { cookingSourceIds, sourceOf } from '../cooking';
import { COCKTAILS, type Cocktail, MIXING_XP } from './cocktails';
import { canMake, openGnomeScreen, takeIngredients } from './gnome-screen';

/**
 * Gnome cocktails as they are made since 7 August 2006: the shaker's Mix-cocktail opens a screen of the seven, a click on one
 * mixes it from the pack, and Pour, with a glass and the garnish in the pack, finishes it. The Drunk Dragon and the Chocolate
 * Saturday are poured first, and heated on a range before the last of it. The shaker comes back with the pouring.
 */
const SCREEN = 436;
const SHAKER = 'rs:cocktail_shaker';
const GLASS = 'rs:cocktail_glass';
/** What a bucket of milk leaves behind; a pot of cream leaves nothing (Lost City 377, gnome_cocktail_shaker.rs2 and _finish.rs2). */
const LEFT_OVER: Record<string, string> = { 'rs:bucket_of_milk': 'rs:bucket' };
/** As anything is cooked on a range (cooking.plugin.ts). */
const HEATS = 896;
const HEAT_SOUND = 2577;

const by = (itemId: number, key: (cocktail: Cocktail) => string | undefined): Cocktail | undefined =>
    COCKTAILS.find(cocktail => {
        const item = key(cocktail);
        return item !== undefined && gameId(item) === itemId;
    });

/** Puts one item in another's place; false when it is no longer there. */
const turnInto = (player: Player, itemId: number, slot: number, into: string): boolean => {
    if (player.inventory.items[slot]?.itemId !== itemId) {
        return false;
    }
    player.inventory.set(slot, { itemId: gameId(into), amount: 1 });
    return true;
};

const openShaker = ({ player }: ItemInteractionAction): void => openGnomeScreen(player, SCREEN, COCKTAILS);

const mix = async ({ player, buttonId }: ButtonAction): Promise<void> => {
    const cocktail = COCKTAILS.find(({ button }) => button === buttonId);
    // One that is black on the screen does nothing
    if (!cocktail || !canMake(player, cocktail) || !player.inventory.has(SHAKER)) {
        return;
    }
    player.interfaceState.closeAllSlots();
    if (!takeIngredients(player, cocktail) || !take(player, [SHAKER])) {
        return;
    }
    give(player, [cocktail.mixed, ...cocktail.ingredients.flatMap(({ item }) => LEFT_OVER[item] ?? [])]);
    player.skills.addExp(Skill.COOKING, MIXING_XP);
    await box(player, cocktail.toFinish);
};

const lacks = (player: Player, { garnishes }: Cocktail): boolean => {
    const missing = garnishes.find(({ item }) => !player.inventory.has(item));
    if (missing) {
        player.sendMessage(`You need ${missing.called} to finish this cocktail.`);
    }
    return missing !== undefined;
};

const finish = (player: Player, { experience }: Cocktail): void => player.skills.addExp(Skill.COOKING, experience - MIXING_XP);

const pour = async ({ player, itemId, itemSlot }: ItemInteractionAction): Promise<void> => {
    const cocktail = by(itemId, ({ mixed }) => mixed);
    if (!cocktail) {
        return;
    }
    if (!player.inventory.has(GLASS)) {
        player.sendMessage('You need an empty cocktail glass to pour this into.');
        return;
    }
    if (cocktail.heated) {
        if (turnInto(player, itemId, itemSlot, SHAKER) && take(player, [GLASS])) {
            give(player, [cocktail.heated.poured]);
        }
        return;
    }
    if (lacks(player, cocktail) || !turnInto(player, itemId, itemSlot, SHAKER)) {
        return;
    }
    const garnishes = cocktail.garnishes.map(({ item }) => item);
    take(player, [GLASS, ...garnishes]);
    give(player, [cocktail.drink]);
    finish(player, cocktail);
    await box(player, 'You pour the cocktail and add the finishing touches.');
};

/** The garnish of the two that are heated: before the range for the Drunk Dragon, after it for the Chocolate Saturday. */
const addIngredients = ({ player, itemId, itemSlot }: ItemInteractionAction): void => {
    const cocktail = by(itemId, ({ heated }) => (heated?.when === 'after' ? heated.poured : heated?.next));
    if (!cocktail?.heated || lacks(player, cocktail)) {
        return;
    }
    const last = cocktail.heated.when === 'before';
    if (!turnInto(player, itemId, itemSlot, last ? cocktail.drink : cocktail.heated.next)) {
        return;
    }
    take(
        player,
        cocktail.garnishes.map(({ item }) => item),
    );
    if (last) {
        finish(player, cocktail);
    }
};

const heat = ({ player, item }: ItemOnObjectAction): void => {
    const cocktail = by(item.itemId, ({ heated }) => (heated?.when === 'after' ? heated.next : heated?.poured));
    const slot = player.inventory.findIndex(item.itemId);
    if (!cocktail?.heated || slot === -1) {
        return;
    }
    const last = cocktail.heated.when === 'after';
    turnInto(player, item.itemId, slot, last ? cocktail.drink : cocktail.heated.next);
    player.playAnimation(HEATS);
    player.playSound(HEAT_SOUND);
    if (last) {
        finish(player, cocktail);
    }
};

const inPack = (itemIds: string | string[], options: string, handler: (action: ItemInteractionAction) => void | Promise<void>) => ({
    type: 'item_interaction' as const,
    widgets: widgets.inventory,
    itemIds,
    options,
    handler,
});
const heatedOnes = COCKTAILS.flatMap(({ heated }) => heated ?? []);

export default {
    pluginId: 'rs:gnome_cocktails',
    hooks: [
        inPack(SHAKER, 'mix-cocktail', openShaker),
        { type: 'button', widgetId: SCREEN, buttonIds: COCKTAILS.map(({ button }) => button), handler: mix },
        inPack(
            COCKTAILS.map(({ mixed }) => mixed),
            'pour',
            pour,
        ),
        inPack(
            heatedOnes.map(({ when, poured, next }) => (when === 'after' ? poured : next)),
            'add-ingredients',
            addIngredients,
        ),
        {
            type: 'item_on_object',
            // "Warm it in an oven" (the cocktail guide)
            objectIds: cookingSourceIds()
                .filter(id => sourceOf(id) === 'range')
                .map(id => `rs:object/${id}`),
            itemIds: heatedOnes.map(({ when, poured, next }) => (when === 'after' ? next : poured)),
            walkTo: true,
            handler: heat,
        },
    ],
} as ContentPlugin;
