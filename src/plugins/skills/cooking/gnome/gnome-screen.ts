import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';

/**
 * The gnome cooking screens of 7 August 2006 ("Gnome Cuisine"): battas (434), bowls (435), cocktails (436) and crunchies
 * (437). The cache has each with its dishes, and a panel for each dish that comes up under the mouse: its level and its
 * ingredients, how many the player holds and how many it takes, which the client counts and colours by itself. The server
 * puts the pictures in: what can be made as it is, what cannot in black, and each ingredient in black that there is too
 * little of (the black copies are the cache's own, Jagex's aluft_*_dummy).
 */
export interface GnomeDish {
    /** The picture that is clicked to make it. */
    button: number;
    level: number;
    /** What it looks like on the screen, and what is shown when it cannot be made. */
    picture: string;
    black: string;
    ingredients: { item: string; amount: number; picture: number; black: string }[];
}

/** A tin of spice "goes a long way" (Aluft Gianne): it is held, and never used up. */
export const SPICE = 'rs:gnome_spice';
/** The black copy of each ingredient, in the cache for these screens. */
const BLACK: Record<string, string> = {
    'rs:vodka': 'rs:unnamed_9557',
    'rs:gin': 'rs:unnamed_9491',
    'rs:whisky': 'rs:unnamed_9491',
    'rs:brandy': 'rs:unnamed_9556',
    'rs:lemon': 'rs:unnamed_9492',
    'rs:orange': 'rs:unnamed_9493',
    'rs:lime': 'rs:unnamed_9555',
    'rs:equa_leaves': 'rs:unnamed_9494',
    'rs:bucket_of_milk': 'rs:unnamed_9495',
    'rs:dwellberries': 'rs:unnamed_9496',
    'rs:pineapple': 'rs:unnamed_9497',
    'rs:lemon_chunks': 'rs:unnamed_9498',
    'rs:orange_chunks': 'rs:unnamed_9498',
    'rs:lime_chunks': 'rs:unnamed_9498',
    'rs:pineapple_chunks': 'rs:unnamed_9498',
    'rs:toads_legs': 'rs:unnamed_9499',
    [SPICE]: 'rs:unnamed_9500',
    'rs:king_worm': 'rs:unnamed_9501',
    'rs:cheese': 'rs:unnamed_9502',
    'rs:tomato': 'rs:unnamed_9503',
    'rs:onion': 'rs:unnamed_9504',
    'rs:cabbage': 'rs:unnamed_9505',
    'rs:potato': 'rs:unnamed_9506',
    'rs:chocolate_bar': 'rs:unnamed_9507',
};
/** A dish's ingredients: each with how many it takes, and the child of the screen its picture is on. */
export const uses = (...of: [item: string, amount: number, picture: number][]): GnomeDish['ingredients'] =>
    of.map(([item, amount, picture]) => ({ item, amount, picture, black: BLACK[item] }));

/** How large the pictures are drawn, in percent of an item in the pack. */
// UNVERIFIED (MT-43): both, fitted by eye to a film of 28 May 2007 (YouTube cC26OwAULXM at 4:05 and 7:44)
const DISH_SIZE = 200;
const INGREDIENT_SIZE = 100;

const holdsEnough = (player: Player, { item, amount }: { item: string; amount: number }): boolean =>
    player.inventory.amount(gameId(item)) >= amount;

export const canMake = (player: Player, dish: GnomeDish): boolean =>
    player.skills.getLevel(Skill.COOKING) >= dish.level && dish.ingredients.every(ingredient => holdsEnough(player, ingredient));

export const openGnomeScreen = (player: Player, screen: number, dishes: GnomeDish[]): void => {
    for (const dish of dishes) {
        const picture = canMake(player, dish) ? dish.picture : dish.black;
        player.outgoingPackets.setItemOnWidget(screen, dish.button, gameId(picture), DISH_SIZE);
        for (const ingredient of dish.ingredients) {
            const shown = holdsEnough(player, ingredient) ? ingredient.item : ingredient.black;
            player.outgoingPackets.setItemOnWidget(screen, ingredient.picture, gameId(shown), INGREDIENT_SIZE);
        }
    }
    player.interfaceState.openWidget(screen, { slot: 'screen' });
};

/** Takes a dish's ingredients, but the spice, out of the pack; false, and nothing taken, when there is too little. */
export const takeIngredients = (player: Player, dish: GnomeDish): boolean => {
    if (!dish.ingredients.every(ingredient => holdsEnough(player, ingredient))) {
        return false;
    }
    for (const { item, amount } of dish.ingredients.filter(ingredient => ingredient.item !== SPICE)) {
        for (let taken = 0; taken < amount; taken++) {
            player.removeFirstItem(gameId(item));
        }
    }
    return true;
};
