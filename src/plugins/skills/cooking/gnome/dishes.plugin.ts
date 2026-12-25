import type { ButtonAction } from '@engine/action/pipe/button.action';
import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { examineItem } from '@engine/world/config/item-examine';
import { box, give, take } from '../by-hand';
import { type Dish, HALF_BAKING_XP, KINDS, type Kind } from './dishes';
import { SPICE, canMake, openGnomeScreen, takeIngredients } from './gnome-screen';

/**
 * Gnome cooking between the bakings, which are cooking.plugin's: the dough into its mould, Prepare with its screen, and the
 * garnish.
 */
// UNVERIFIED (MT-46): the words of the box after preparing one, which tells "that you need to bake it again, and the final ingredient you
// must add", as examining the half made dish does again (tip.it's guide, 28 September 2006): the examine's own stand in for them. The
// garnishes' lines are Lost City 377's, from before that August, and how a chocolate bomb's lack is told is made after its
// cocktails'. No animation or sound is known of either. A film of each would settle them.
const DOUGH = 'rs:gianne_dough';
const CREAM = 'rs:pot_of_cream';

const shape =
    ({ mould, raw, shaped }: Kind) =>
    ({ player }: ItemOnItemAction): void => {
        if (take(player, [DOUGH, mould])) {
            give(player, [raw]);
            player.sendMessage(shaped);
        }
    };

const prepare =
    ({ screen, dishes }: Kind) =>
    ({ player }: ItemInteractionAction): void =>
        openGnomeScreen(player, screen, dishes);

const make =
    ({ dishes, halfBaked, experience }: Kind) =>
    async ({ player, buttonId }: ButtonAction): Promise<void> => {
        const dish = dishes.find(({ button }) => button === buttonId);
        // One that is black on the screen does nothing
        if (!dish || !player.inventory.has(halfBaked) || !canMake(player, dish)) {
            return;
        }
        player.interfaceState.closeAllSlots();
        takeIngredients(player, dish);
        take(player, [halfBaked]);
        give(player, [dish.halfMade]);
        player.skills.addExp(Skill.COOKING, experience);
        await box(player, examineItem(gameId(dish.halfMade)) ?? '');
    };

const nameOf = (key: string): string => findItem(key)!.name.toLowerCase();

const lacksGarnish = (player: Player, garnish: NonNullable<Dish['garnish']>): boolean => {
    if (garnish.every(({ item, amount }) => player.inventory.amount(gameId(item)) >= amount)) {
        return false;
    }
    const wanted = garnish.map(({ item, amount }) => (item === CREAM ? `${amount} pots of cream` : nameOf(item)));
    player.sendMessage(`You need ${wanted.join(' and ')} to finish this dish.`);
    return true;
};

const finish =
    ({ called, experience: forPreparing }: Kind, { baked, garnish, dish, experience }: Dish) =>
    ({ player }: ItemOnItemAction): void => {
        if (!baked || !garnish || lacksGarnish(player, garnish)) {
            return;
        }
        const used = garnish.filter(({ item }) => item !== SPICE).flatMap(({ item, amount }) => new Array<string>(amount).fill(item));
        if (!take(player, [baked, ...used])) {
            return;
        }
        give(player, [dish]);
        for (const { item } of garnish) {
            player.sendMessage(
                item === CREAM ? `You pour thick cream over the ${called}.` : `You sprinkle the ${nameOf(item)} over the ${called}.`,
            );
        }
        player.skills.addExp(Skill.COOKING, experience - HALF_BAKING_XP - forPreparing);
    };

export default {
    pluginId: 'rs:gnome_dishes',
    hooks: KINDS.flatMap(kind => [
        { type: 'item_on_item', items: [{ item1: DOUGH, item2: kind.mould }], handler: shape(kind) },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: kind.halfBaked, options: 'prepare', handler: prepare(kind) },
        { type: 'button', widgetId: kind.screen, buttonIds: kind.dishes.map(({ button }) => button), handler: make(kind) },
        ...kind.dishes.flatMap(dish =>
            dish.baked && dish.garnish
                ? [
                      {
                          type: 'item_on_item',
                          items: dish.garnish.map(({ item }) => ({ item1: item, item2: dish.baked })),
                          handler: finish(kind, dish),
                      },
                  ]
                : [],
        ),
    ]),
} as ContentPlugin;
