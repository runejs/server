import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { BARK, FLAT, HAZELMERES_SCROLL, Stage, goesFrom, owns, stageOf } from './stages';

/** Hazelmere, who knows the old tongue alone: hazelmere.rs2. His clue scrolls are the treasure trails' own. UNVERIFIED (CQ-119). */
const speaks: DialogueTree = [
    text => `The mage starts to speak but all you hear is:`,
    mage => [Mood.happy, `Blah. Blah, blah, blah, blah...blah!`],
];

const writesItDown = (player: Player): DialogueTree =>
    [
        mage => [Mood.neutral, `Blah, blah...Daconia...blah, blah.`],
        ...(owns(player, HAZELMERES_SCROLL)
            ? [text => `You still can't understand Hazelmere.\nThe mage wrote it down for you on a scroll.`]
            : [
                  player => [Mood.neutral, `Can you write this down and I'll try and translate it?`],
                  mage => [Mood.quiz, `Blah, blah?`],
                  text => `You make a writing motion.\nThe mage scribbles something down on a scroll.`,
                  item => [HAZELMERES_SCROLL, `Hazelmere has given you the scroll.`, FLAT],
                  execute(() => giveOrDrop(player, { itemId: gameId(HAZELMERES_SCROLL), amount: 1 })),
              ]),
    ] as DialogueTree;

const takesBark = (player: Player): DialogueTree =>
    [
        ...speaks,
        ...(player.inventory.has(BARK)
            ? [
                  item => [BARK, `You give the bark sample to Hazelmere.`, FLAT],
                  text => `The mage carefully examines the sample.`,
                  execute(() => {
                      if (player.removeFirstItem(BARK) !== -1) {
                          goesFrom(player, Stage.started, Stage.heardHazelmere);
                      }
                  }),
                  ...writesItDown(player),
              ]
            : [text => `You still can't understand the mage.\nKing Narnode said to give him the bark sample.`]),
    ] as DialogueTree;

export const talkToHazelmere = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const stage = stageOf(player);
    const tree = stage === Stage.started ? takesBark(player) : stage === Stage.heardHazelmere ? writesItDown(player) : speaks;
    await dialogue([player, { npc, key: 'mage' }], tree);
};
