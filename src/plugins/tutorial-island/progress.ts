import type { Player } from '@engine/world/actor/player/player';

/**
 * The steps of Tutorial Island, by the numbers of the tutorial's varp in Lost City 377's tutorial.constant. A step names
 * what the player has reached; what it shows is instructions.ts's.
 */
export const Step = {
    start: 0,
    designedCharacter: 1,
    interactWithScenery: 4,
    movingAround: 10,
} as const;

/**
 * Where the step is saved. Only a character made while the tutorial is on ever has one, so turning `tutorialEnabled` on
 * leaves every older character alone, and turning it off again leaves those on the island able to finish.
 */
const SAVED = 'tutorialIslandStep';

/** The player's step, or undefined for one who is not in the tutorial. */
export const tutorialStep = (player: Player): number | undefined => player.savedMetadata[SAVED];

export const inTutorial = (player: Player): boolean => tutorialStep(player) !== undefined;

export const saveTutorialStep = (player: Player, step: number): void => {
    player.savedMetadata[SAVED] = step;
};
