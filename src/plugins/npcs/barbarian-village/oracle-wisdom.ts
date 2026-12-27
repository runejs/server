import { randomBetween } from '@engine/util/rng';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Oracle of Ice Mountain, who has seven answers to one question. The other 23 of the OSRS wiki's Transcript:Oracle (rev 15094804), and of Lost
 * City 377's oracle.rs2 after it, came with Dragon Slayer's rework on 18 June 2007: the RuneScape wiki's Oracle names each of them. The words of the
 * seven are the transcript's, the moods Lost City's. Her map piece is Dragon Slayer's, whose talk offers the same question; her challenge scroll the
 * treasure trails'.
 */
export const ANSWERS: [(typeof Mood)[keyof typeof Mood], string][] = [
    [Mood.neutral, `The light at the end of the tunnel is the demon-infested lava pit.`],
    [Mood.neutral, `Beware the cabbage: it is both green AND leafy.`],
    [Mood.neutral, `Too many cooks spoil the anchovy pizza.`],
    [Mood.neutral, `Is it time to wake up? I am not sure...`],
    [Mood.neutral, `When in Asgarnia, do as the Asgarnians do.`],
    [Mood.neutral, `There are no crisps at the party.`],
    [Mood.neutral, `Help wanted? Enquire within.`],
];

export const askForWisdom = (): DialogueTree => {
    const answer = ANSWERS[randomBetween(0, ANSWERS.length - 1)];
    return [player => [Mood.quiz, `Can you impart your wise knowledge to me, O Oracle?`], oracle => answer];
};
