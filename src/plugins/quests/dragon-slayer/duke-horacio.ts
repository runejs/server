import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { ANTI_DRAGON_SHIELD, carries, giveOrDrop, stageOf, stateOf, wears } from './stages';

/**
 * Duke Horacio's anti-dragon shield: Lost City 377's duke_horacio.rs2 offers "I seek a shield that will protect me from
 * the dragon's breath." first in his menu to a player Oziach sent to him (or who has slain the dragon) and who has
 * none carried or worn, and hands one over.
 *
 * His menu is Rune Mysteries' (rune-mysteries/duke-horacio.ts): the plugin adds the shield to it with offerAtDuke.
 */

/** Whether he offers the shield. */
export const offersShield = (player: Player): boolean =>
    (stateOf(player).knowsAboutShield || stageOf(player) === 'complete') &&
    !carries(player, ANTI_DRAGON_SHIELD) &&
    !wears(player, ANTI_DRAGON_SHIELD);

// UNVERIFIED (CQ-49): his words and the player's, Classic's by Lost City (nomadgaming.com, November 2005, has the choice as
// "... that will protect me from dragon breath."). A film would settle them.
export const shieldBranch = (player: Player): [string, DialogueTree] => [
    `I seek a shield that will protect me from the dragon's breath.`,
    [
        player => [Mood.neutral, `I seek a shield that will protect me from the dragon's breath.`],
        duke => [Mood.quiz, `A knight going on a dragon quest, hmm? A most worthy cause. Guard this well my friend.`],
        execute(() => giveOrDrop(player, ANTI_DRAGON_SHIELD)),
        item => [ANTI_DRAGON_SHIELD, `The Duke hands you a shield.`],
    ],
];
