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
    openWorn: 370,
    wornOpened: 380,
    statsOpened: 385,
    daggerHeld: 390,
    changeWeapons: 400,
    openCombat: 410,
    combatOpened: 420,
    inRatPit: 430,
    fightRat: 440,
    firstKill: 450,
    rangeRats: 460,
    combatDone: 470,
    findBank: 500,
    bankOpened: 510,
    findAdvisor: 520,
    adviceHeard: 530,
    findChapel: 540,
    openPrayer: 550,
    prayerOpened: 560,
    openFriends: 570,
    openIgnore: 580,
    ignoreOpened: 590,
    chapelDone: 600,
    findMagicInstructor: 610,
    openMagic: 620,
    magicOpened: 630,
    castSpell: 640,
    spellSplashed: 650,
    spellLanded: 660,
} as const;

/**
 * Where the step is saved. Only a character made to start here ever has one, so turning the tutorial on leaves every
 * older character alone, and turning it off again leaves those on the island able to finish.
 */
const SAVED = 'tutorialIslandStep';

/** The player's step, or undefined for one who is not in the tutorial. */
export const tutorialStep = (player: Player): number | undefined => player.savedMetadata[SAVED];

export const inTutorial = (player: Player): boolean => tutorialStep(player) !== undefined;

/** The island teaches a skill to level 3 and no further (RuneHQ's guide of 2005; Lost City 377's tutorial_give_xp). */
const TAUGHT_LEVEL = 3;

export const limitExperience = (player: Player): void => {
    player.skills.experienceLimit = inTutorial(player) ? TAUGHT_LEVEL : undefined;
};

export const saveTutorialStep = (player: Player, step: number): void => {
    player.savedMetadata[SAVED] = step;
    limitExperience(player);
};

/** The player is out of the tutorial, for good. */
export const endTutorial = (player: Player): void => {
    delete player.savedMetadata[SAVED];
    limitExperience(player);
};

/** Whether the player has a combat tab: everyone but those the Combat Instructor has yet to show it to. */
export const hasCombatTab = (player: Player): boolean => (tutorialStep(player) ?? Step.openCombat) >= Step.openCombat;
