import type { DialogueTree } from '@engine/world/actor/dialogue';
import { execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Phoenix, gangsOf, isComplete, setPhoenix } from './stages';

/**
 * The quest's choice in Reldo's menu (377's reldo.rs2), which The Knight's Sword's talkToReldo builds, in a file of its
 * own so that his menu and this quest's hooks for him do not import each other.
 */

/** "I'm in search of a quest.", offered while the Phoenix route has not begun (Black Arm or not), and the quest is not done. */
export const arravReldoBranches = (player: Player): [string, DialogueTree][] =>
    gangsOf(player).phoenix === Phoenix.notStarted && !isComplete(player)
        ? [
              [
                  `I'm in search of a quest.`,
                  [
                      player => [Mood.neutral, `I'm in search of a quest.`],
                      reldo => [Mood.neutral, `Hmmm. I don't... believe there are any here...`],
                      reldo => [Mood.confused, `Let me think actually...`],
                      reldo => [
                          Mood.neutral,
                          `Ah yes. I know. If you look in a book called 'The Shield of Arrav', you'll find a quest in there.`,
                      ],
                      execute(() => setPhoenix(player, Phoenix.started)),
                      reldo => [Mood.confused, `I'm not sure where the book is mind you... but I'm sure it's around here somewhere.`],
                  ],
              ],
          ]
        : [];
