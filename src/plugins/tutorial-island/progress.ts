import type { Player } from '@engine/world/actor/player/player';

/**
 * The steps of Tutorial Island, by the numbers of the tutorial's varp in Lost City 377's tutorial.constant, and between
 * them for the steps of October 2006 it lacks. A step names what the player has reached; what it shows is
 * instructions.ts's.
 */
export const Step = {
    start: 0,
    designedCharacter: 1,
    openSettings: 2,
    settingsOpened: 3,
    interactWithScenery: 4,
    movingAround: 10,
    viewInventory: 20,
    cutTree: 30,
    buildFire: 40,
    openSkills: 50,
    viewSkills: 60,
    catchShrimp: 70,
    cookShrimp: 80,
    cookOnFire: 85,
    burntShrimp: 90,
    survivalDone: 120,
    findChef: 130,
    talkToChef: 140,
    makeDough: 150,
    cookDough: 160,
    openMusic: 170,
    musicOpened: 180,
    openEmotes: 190,
    tryEmote: 191,
    openRunControls: 192,
    turnOnRun: 195,
    runToGuide: 200,
    findQuestGuide: 220,
    openJournal: 230,
    journalOpened: 240,
    enterCaves: 250,
    findMiningInstructor: 260,
    prospect: 270,
    prospectedCopper: 274,
    prospectedTin: 275,
    prospectedTinLast: 279,
    prospectedCopperLast: 280,
    mineRocks: 290,
    minedCopper: 294,
    minedTin: 295,
    smelt: 320,
    barMade: 330,
    smithDagger: 340,
    miningDone: 350,
    findCombatInstructor: 360,
} as const;

/**
 * Where the step is saved. Only a character made to start here ever has one, so turning the tutorial on leaves every
 * older character alone, and turning it off again leaves those on the island able to finish.
 */
const SAVED = 'tutorialIslandStep';

/** The player's step, or undefined for one who is not in the tutorial. */
export const tutorialStep = (player: Player): number | undefined => player.savedMetadata[SAVED];

export const inTutorial = (player: Player): boolean => tutorialStep(player) !== undefined;

export const saveTutorialStep = (player: Player, step: number): void => {
    player.savedMetadata[SAVED] = step;
};
