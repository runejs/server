import type { Player } from '@engine/world/actor/player/player';

const KEY = 'gnomeTraining';

/** How far a player has got with the two who train for Gianne jnr.'s delivery service, and who has recommended them. */
interface Training {
    /** The step of Blurberry's cocktail lessons: 0 not begun, and past his last once he has recommended them. */
    cocktails?: number;
}

const trainingOf = (player: Player): Training => (player.savedMetadata[KEY] as Training | undefined) ?? {};

export const cocktailStep = (player: Player): number => trainingOf(player).cocktails ?? 0;

export const setCocktailStep = (player: Player, step: number): void => {
    player.savedMetadata[KEY] = { ...trainingOf(player), cocktails: step } satisfies Training;
};
