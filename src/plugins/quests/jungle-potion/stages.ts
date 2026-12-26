import type { QuestVarps } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Jungle Potion. Lost City 377's quest_junglepotion and trufitus.rs2 are the ground of it, corrected by OSRS recordings where they show the
 * same thing: the vine (1148 and 1875), the way into the cave and out of it (73 and 75), Trufitus' last words (1102). What must be so, line by
 * line: plans/server/review/jungle-potion-should-be-so.md.
 *
 * Stages are Jagex's varp 175, which is 12 once the quest is done: a herb asked for, and that herb found, five times over.
 */
export const QUEST_ID = 'rs:jungle_potion';
const VARP = 175;
const COMPLETE = 12;

export const Stage = {
    notStarted: 0,
    wantsSnakeWeed: 1,
    wantsArdrigal: 3,
    wantsSitoFoil: 5,
    wantsVolenciaMoss: 7,
    wantsRoguesPurse: 9,
    givenAll: 11,
} as const;

/** A herb he asks for, by the stage at which he does. One found is a stage further, and one given another. */
export interface Herb {
    wantedAt: number;
    /** As it is found, and once it is known. */
    unidentified: string;
    itemKey: string;
    /** As Trufitus writes it. */
    name: string;
}

export const HERBS = {
    snakeWeed: { wantedAt: Stage.wantsSnakeWeed, unidentified: 'rs:herb', itemKey: 'rs:snake_weed', name: 'Snake Weed' },
    ardrigal: { wantedAt: Stage.wantsArdrigal, unidentified: 'rs:herb:1527', itemKey: 'rs:ardrigal', name: 'Ardrigal' },
    sitoFoil: { wantedAt: Stage.wantsSitoFoil, unidentified: 'rs:herb:1529', itemKey: 'rs:sito_foil', name: 'Sito Foil' },
    volenciaMoss: { wantedAt: Stage.wantsVolenciaMoss, unidentified: 'rs:herb:1531', itemKey: 'rs:volencia_moss', name: 'Volencia Moss' },
    roguesPurse: { wantedAt: Stage.wantsRoguesPurse, unidentified: 'rs:herb:1533', itemKey: 'rs:rogues_purse', name: 'Rogues Purse' },
} as const satisfies Record<string, Herb>;
export type HerbName = keyof typeof HERBS;

export const foundAt = ({ wantedAt }: Herb): number => wantedAt + 1;
export const givenAt = ({ wantedAt }: Herb): number => wantedAt + 2;

export const stageOf = (player: Player): number => {
    const quest = player.getQuest(QUEST_ID);
    return quest.complete ? COMPLETE : Number(quest.progress);
};

export const isDone = (player: Player): boolean => stageOf(player) === COMPLETE;

export const setStage = (player: Player, stage: number): void => player.setQuestProgress(QUEST_ID, stage);

/** The herb he waits for, whether it is found yet or not. */
export const wantedHerb = (player: Player): HerbName | undefined => {
    const stage = stageOf(player);
    return (Object.keys(HERBS) as HerbName[]).find(name => stage === HERBS[name].wantedAt || stage === foundAt(HERBS[name]));
};

export const carries = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey);

export const jungleVarps: QuestVarps = quest => [{ varp: VARP, value: quest.complete ? COMPLETE : Number(quest.progress) }];
