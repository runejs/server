import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Sigmund, the Duke of Lumbridge's advisor, to somebody who has not begun The Lost Tribe: OSRS's Transcript:Sigmund while the Duke still has his own errand
 * for them, Rune Mysteries, and its Transcript:The Lost Tribe after that. Whether to help with the cellar is the quest's to ask.
 *
 * UNVERIFIED (MF-191): that the words are of 2006 (both games have 7 of its 9 sentences, so of August 2007 or before), and the faces. A film of 2006 of him
 * would settle them.
 */
const DUKES_ERRAND = 'rs:rune_mysteries';

const whatQuest = (player: Player): DialogueTree =>
    questStageReached(questProgressOf(player, DUKES_ERRAND), 'complete')
        ? [
              npc => [Mood.neutral, `There was recently some damage to the castle cellar. Part of the wall has collapsed.`],
              npc => [Mood.neutral, `The Duke insists that it was an earthquake, but I think some kind of monsters are to blame.`],
          ]
        : [
              npc => [
                  Mood.neutral,
                  `I hear the Duke has a task for an adventurer. Otherwise, if you want to make yourself useful, there are always evil monsters to slay.`,
              ],
              player => [Mood.neutral, `Okay, I might just do that.`],
          ];

export default {
    pluginId: 'rs:before_the_lost_tribe',
    hooks: [
        plainTalk('rs:sigmund', player => [
            npc => [Mood.quiz, `Can I help you?`],
            options => [
                `Do you have any quests for me?`,
                [player => [Mood.quiz, `Do you have any quests for me?`], ...whatQuest(player)],
                `Who are you?`,
                [
                    player => [Mood.quiz, `Who are you?`],
                    npc => [Mood.neutral, `I'm the Duke's advisor.`],
                    player => [Mood.quiz, `Can you give me any advice then?`],
                    npc => [
                        Mood.neutral,
                        `I only advise the Duke. But if you want to make yourself useful, there are evil goblins to slay on the other side of the river.`,
                    ],
                ],
            ],
        ]),
    ],
} satisfies ContentPlugin;
