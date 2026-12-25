import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';

const KEY = 'gnomeTraining';

/** How far a player has got with the two who train for Gianne jnr.'s delivery service, and who has recommended them. */
interface Training {
    /** The step of Blurberry's cocktail lessons: 0 not begun, and COCKTAILS_LEARNED once he has recommended them. */
    cocktails?: number;
    /** The same of Aluft Gianne snr.'s cooking. */
    cooking?: number;
}

/** The guide, and four drinks. */
export const COCKTAILS_LEARNED = 6;
/** The cook book, and four dishes. */
export const COOKING_LEARNED = 6;

const trainingOf = (player: Player): Training => (player.savedMetadata[KEY] as Training | undefined) ?? {};

export const cocktailStep = (player: Player): number => trainingOf(player).cocktails ?? 0;

export const setCocktailStep = (player: Player, step: number): void => {
    player.savedMetadata[KEY] = { ...trainingOf(player), cocktails: step } satisfies Training;
};

export const cookingStep = (player: Player): number => trainingOf(player).cooking ?? 0;

export const setCookingStep = (player: Player, step: number): void => {
    player.savedMetadata[KEY] = { ...trainingOf(player), cooking: step } satisfies Training;
};

export type Items = [item: string, amount: number][];

/** What a lesson takes, one by one: into the pack, or to the ground when it is full. */
export const giveAll = (player: Player, items: Items): void => {
    for (const [item, amount] of items) {
        for (let given = 0; given < amount; given++) {
            giveOrDrop(player, { itemId: gameId(item), amount: 1 });
        }
    }
};
