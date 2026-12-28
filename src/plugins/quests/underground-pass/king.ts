import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { drawsGrid } from './grid';
import { QUEST_ID, Stage, isDone, stageOf } from './stages';

/** What King Lathas asks of whoever has found him out, and hears at the end: king_lathas.rs2. He is Biohazard's, whose file asks here. */

/** Jagex's manual, 2 November 2006 (article 1782). */
const RANGED = 25;

const asks = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello King Lathas.`],
    king => [Mood.happy, `Adventurer, thank Saradomin for your arrival!`],
    player => [Mood.quiz, `Have your scouts found a way through the mountains?`],
    // UNVERIFIED (CB-127): what he says to who shoots too badly: RuneScape's alone, by Lost City. A film would settle it
    ...(player.skills.ranged.levelForExp < RANGED
        ? [
              king => [
                  Mood.neutral,
                  `I appreciate your enthusiasm adventurer. However, I fear you are not yet ready for the challenges ahead. Return to me when you are and we will discuss our next steps.`,
              ],
          ]
        : [
              king => [
                  Mood.sad,
                  `Not quite, we found a path to where we expected to find the Well of Voyage, an ancient portal to the west RuneScape.`,
              ],
              king => [Mood.neutral, `However during recent times a cluster of cultists have settled there, run by a madman named Iban.`],
              player => [Mood.quiz, `Iban?`],
              king => [Mood.neutral, `A crazy loon who claims to be the son of Zamorak.`],
              execute(() => {
                  if (stageOf(player) === Stage.notStarted) {
                      drawsGrid(player);
                      player.setQuestProgress(QUEST_ID, Stage.asked);
                  }
              }),
              king => [
                  Mood.neutral,
                  `Go meet my main tracker, Koftik. He will help you. He waits for you at the west side of West Ardougne.`,
              ],
              king => [Mood.neutral, `We must find a way through these caverns if we are to stop my brother Tyras.`],
              player => [Mood.neutral, `I'll do my best Lathas.`],
              king => [
                  Mood.neutral,
                  `A warning traveller, the underground pass is lethal. We lost many men exploring those caverns. Go prepared with food and armour or you won't last long.`,
              ],
          ]),
];
const HOW_GOES_IT: DialogueTree = [
    player => [Mood.happy, `Hello King Lathas.`],
    king => [Mood.happy, `Traveller, how are you managing down there?`],
    player => [Mood.neutral, `It's a pretty nasty place but I'm OK.`],
    king => [Mood.neutral, `Well keep up the good work.`],
];
/** On the film of May 2007 word for word, "truely" and all; Lost City lacks the third box. */
const ANY_NEWS: DialogueTree = [
    king => [Mood.quiz, `The traveller returns, any news?`],
    player => [Mood.happy, `Indeed, the quest is complete, Lathas. I have defeated Iban and his undead minions.`],
    king => [Mood.happy, `Incredible, you are a truely awesome warrior. Now we can begin to restore the Well of Voyage.`],
    king => [
        Mood.happy,
        `Once our mages have re-summoned the well, I will send a band of troops led by yourself to head into west RuneScape and stop Tyras.`,
    ],
    player => [Mood.neutral, `I will be ready and waiting.`],
    king => [Mood.happy, `Your loyalty is appreciated, traveller.`],
];
const WELL_IS_COMING: DialogueTree = [
    player => [Mood.happy, `Hello King Lathas.`],
    king => [
        Mood.happy,
        `Well hello there traveller. The magi are still resurrecting the Well of Voyage, but I'll have word sent to you as soon as it's ready.`,
    ],
    player => [Mood.happy, `Ok then, take care.`],
    king => [Mood.happy, `You too.`],
];

export const speaksOfPass: npcInteractionActionHandler = async ({ player, npc }) => {
    const speakers = [player, { npc, key: 'king' }];
    if (stageOf(player) !== Stage.ibanIsDead) {
        const tree = isDone(player) ? WELL_IS_COMING : stageOf(player) === Stage.notStarted ? asks(player) : HOW_GOES_IT;
        await dialogue(speakers, tree);
        return;
    }
    if ((await dialogue(speakers, ANY_NEWS)) && player.inWorld && stageOf(player) === Stage.ibanIsDead) {
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};
