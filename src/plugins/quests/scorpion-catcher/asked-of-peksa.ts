import type { DialogueTree } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, stageOf } from './stages';

const QUESTION = "I've heard you have a small scorpion in your possession.";

/** Peksa's third choice, while the seer's merchant is all the player has to go by (peksa.rs2). Spread into his menu. */
export const asksForTheScorpion = (player: Player): (string | DialogueTree)[] =>
    stageOf(player) === Stage.toldOfAll
        ? [
              QUESTION,
              [
                  player => [Mood.shifty, QUESTION],
                  peksa => [Mood.quiz, `Now how could you know about that, I wonder?\nMind you, I don't have it anymore.`],
                  peksa => [Mood.shifty, `I gave it as a present to my brother Ivor when I visited our outpost northwest of Camelot.`],
                  peksa => [Mood.laugh, `Well, actually I hid it in his bed so it would nip him.\nIt was a bit of a surprise gift.`],
              ],
          ]
        : [];
