import type { DialogueTree } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, stageOf } from './stages';

const QUESTION = "I'm in search of a man named Avan Fitzharmon.";

/** What Al Kharid's traders say to it, but for the one who has seen him. */
export const HAS_NOT_SEEN_HIM =
    "Can't say as I've seen him... I'm sure if he's been to Al Kharid recently someone around here will have though.";

/**
 * Family Crest's choice in the talks of Al Kharid's traders, their last, for as long as Caleb's word is all the player has to go by (Lost City
 * 377: gem_trader.rs2, kebab_seller.rs2, silk_trader.rs2, zeke.rs2). Spread into a menu; `answer` is in the speaker's own name.
 */
export const asksForAvan = (player: Player, answer: DialogueTree, mood: string = Mood.neutral): (string | DialogueTree)[] =>
    stageOf(player) === Stage.toldOfAvan ? [QUESTION, [player => [mood, QUESTION], ...answer]] : [];
