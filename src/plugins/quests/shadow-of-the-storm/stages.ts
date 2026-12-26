import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { QuestVarps } from '@engine/config/quest-config';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Shadow of the Storm. There is no script of it anywhere: it is made from two recordings of the whole quest (OSRS 572, ticks 602 to 1434,
 * and 3333, ticks 1343 to 2499), which agree to the tile and the tick, and where neither shows a thing from Old School's transcript. What
 * must be so, line by line: plans/server/review/storm-should-be-so.md.
 *
 * Stages are Jagex's agrith_quest (varbit 1372), which is 125 once the quest is done.
 */
export const QUEST_ID = 'rs:shadow_of_the_storm';

export const Stage = {
    notStarted: 0,
    started: 10,
    /** Badden has said to join the wizards. */
    infiltrates: 20,
    inGroup: 30,
    /** Denath has taught the words. */
    knowsWords: 40,
    /** Matthew has told of Josef and the book. */
    knowsOfBook: 50,
    /** The golem has told of the kiln. */
    knowsOfKiln: 60,
    bookRead: 70,
    /** Denath has called them together. */
    firstRitual: 80,
    /** He is home, the portal is closing, Eric lies under the rubble. */
    denathGone: 90,
    tanyaDead: 100,
    eightAgain: 110,
    demonHere: 120,
    /** The skill is still to be chosen. */
    demonDead: 124,
} as const;

const COMPLETE = 125;

/** Where Dave, Badden, Reen and the golem are, varbits 1379 to 1382: each as the client draws him. */
export const Dave = { atDoor: 0, inPassage: 1, walksOff: 2, inRoom: 3 } as const;
export const Priest = { away: 0, inUzer: 1, walksOff: 2, inRoom: 3 } as const;
export const Golem = { unasked: 0, refused: 1, reprogrammed: 2, hasSigil: 3 } as const;
/** And by The Golem's own varbit 348, the clay on him: whole he stands in the ruins at 4, and is back there when the demon is dead. */
export const GolemsClay = { inRuins: 4, walksOff: 5, inRoom: 6 } as const;

/** The five words by their place in the menu. */
export const WORDS = ['Caldar', 'Nahudu', 'Agrith-Naar', 'Camerinthum', 'Tarren'] as const;

/** The skills the sword's power can go into. */
export type Chosen = 'strength' | 'attack' | 'defence' | 'hitpoints' | 'ranged';

export interface StormState {
    /** The words in the order of the book, each by its place in {@link WORDS}. Denath teaches them the other way round. */
    words: number[];
    /** Which of the four kilns has the book. */
    kiln: number;
    golem: number;
    dave: number;
    badden: number;
    reen: number;
    /** Told once each what hits them. */
    knowsRocks: boolean;
    knowsStorm: boolean;
    /** Denath's and Tanya's sigils, picked up from where they fell. */
    hasDenaths: boolean;
    hasTanyas: boolean;
    /** What the player was given at the end. */
    skill?: Chosen;
}

const AT_FIRST: StormState = {
    words: [],
    kiln: 0,
    golem: Golem.unasked,
    dave: Dave.atDoor,
    badden: Priest.away,
    reen: Priest.away,
    knowsRocks: false,
    knowsStorm: false,
    hasDenaths: false,
    hasTanyas: false,
};

export const stateOf = (player: Player): StormState => ({ ...AT_FIRST, ...player.getQuest(QUEST_ID).metadata });

export const update = (player: Player, changes: Partial<StormState>): void => {
    Object.assign(player.getQuest(QUEST_ID).metadata, changes);
    player.sendQuestVarps(QUEST_ID);
};

const FIRST_WORD_VARBIT = 1373;

export const stormVarps: QuestVarps = quest => {
    const { words, kiln, golem, dave, badden, reen }: StormState = { ...AT_FIRST, ...quest.metadata };
    return [
        { varbit: 1372, value: quest.complete ? COMPLETE : Number(quest.progress) },
        ...WORDS.map((_, place) => ({ varbit: FIRST_WORD_VARBIT + place, value: words[place] ?? 0 })),
        { varbit: 1378, value: kiln },
        { varbit: 1379, value: golem },
        { varbit: 1380, value: dave },
        { varbit: 1381, value: badden },
        { varbit: 1382, value: reen },
    ];
};

export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? COMPLETE : Number(quest.progress);
};

/** What it takes to begin: Jagex's manual (article 2141, 2 November 2006) and tip.it (22 September 2006); the level is one's own, not a potion's. */
export const CRAFTING_LEVEL = 30;
export const hasSlainDelrith = (player: Player): boolean => questProgressOf(player, 'rs:demon_slayer') === 'complete';
export const hasMendedGolem = (player: Player): boolean => questProgressOf(player, 'rs:the_golem') === 'complete';
export const hasCraft = (player: Player): boolean => player.skills.getLevel('crafting', true) >= CRAFTING_LEVEL;

export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;
export const isBetween = (player: Player, first: number, last: number): boolean => stageOf(player) >= first && stageOf(player) <= last;

export const setStage = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);

/** On to a stage, for whoever is not so far yet. */
export const reach = (player: Player, stage: number): void => {
    if (stageOf(player) < stage) {
        setStage(player, stage);
    }
};

/** Draws the five words, none of them twice; once for a player. */
export const drawWords = (player: Player): void => {
    if (stateOf(player).words.length === WORDS.length) {
        return;
    }
    const left = WORDS.map((_, place) => place);
    const words = WORDS.map(() => left.splice(randomBetween(0, left.length - 1), 1)[0]);
    update(player, { words });
};

const inWords = (places: number[]): string => places.map(place => WORDS[place]).join(' ');
/** As Denath teaches them: backwards. */
export const taughtWords = (player: Player): string => inWords([...stateOf(player).words].reverse());

/** How many of the four are still to be brought back: Dave, Badden, Reen and the golem. */
export const missing = (player: Player): number => {
    const { dave, badden, reen, golem } = stateOf(player);
    return [dave === Dave.inRoom, badden === Priest.inRoom, reen === Priest.inRoom, golem === Golem.hasSigil].filter(is => !is).length;
};

/** Sigils still to be handed out, and the player's own: Dave has had Eric's from the first. */
export const sigilsWanted = (player: Player): number => {
    const { badden, reen, golem } = stateOf(player);
    return [badden < Priest.walksOff, reen < Priest.walksOff, golem < Golem.hasSigil].filter(is => is).length + 1;
};

export const SILVERLIGHT = 'rs:silverlight';
/** Silverlight stained black with a mushroom. */
export const BLACK_SILVERLIGHT = 'rs:silverlight:6745';
export const DARKLIGHT = 'rs:darklight';
export const MOULD = 'rs:demonic_sigil_mould';
export const SIGIL = 'rs:demonic_sigil';
export const BOOK = 'rs:demonic_tome';

/** In the pack or worn. */
export const carries = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey) || player.equipment.has(itemKey);
export const hasAnySilverlight = (player: Player): boolean => carries(player, SILVERLIGHT) || carries(player, BLACK_SILVERLIGHT);

export const sigilsOf = (player: Player): number => player.inventory.amount(SIGIL);
