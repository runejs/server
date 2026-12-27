import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Sophanem's sphinx and its cat, to somebody who has begun neither quest there: OSRS's Transcript:Sphinx and Transcript:Neite. The town's workers are not
 * here: what OSRS has them say is of the plague that came with Contact!.
 * The wanderer by the pyramid is, as she speaks to somebody without a cat: OSRS's Transcript:Icthlarin's Little Helper. Two more answers stand there without what
 * comes of them, "No, I don't like cats. They're nasty cruel creatures." and "I have no time for idle chit chat. I've got to go.": they are left out.
 *
 * UNVERIFIED (MF-188, MF-191): that the words are of 2006, and the faces. "Bring your cat to me again" is odd to somebody whom the Sphinx has never met, but OSRS's
 * page has it as what anybody without a cat is told. A film of 2006 would settle it.
 */
export default {
    pluginId: 'rs:before_icthlarins_little_helper',
    hooks: [
        { ...plainTalk('rs:neite', []), handler: ({ npc }) => npc.say(`Miaoww`) },
        plainTalk('rs:wanderer:2006', [
            player => [Mood.happy, `Good day, wanderer.`],
            npc => [Mood.neutral, `Hello to you too, adventurer.`],
            npc => [Mood.shifty, `Hmm... You have the smell of cats about you. Do you have one?`],
            options => [
                `Yes, but I've not brought it with me. Cats are no adventurers.`,
                [
                    player => [Mood.neutral, `Yes, but I've not brought it with me. Cats are no adventurers.`],
                    npc => [Mood.angry, `Filthy nasty creatures! Don't ever bring one near me!`],
                    player => [Mood.confused, `Um okay...`],
                ],
                `Why do you ask?`,
                [
                    player => [Mood.quiz, `Why do you ask?`],
                    npc => [Mood.shifty, `Oh no reason whatsoever...`],
                    npc => [Mood.angry, `Except that I hate cats! Don't ever bring one near me!`],
                    player => [Mood.confused, `Um okay...`],
                ],
            ],
        ]),
        plainTalk('rs:sphinx', [
            player => [Mood.happy, `Good day.`],
            npc => [
                Mood.neutral,
                `I have no interest in speaking with you. You should bring your cat to me again. The two of us have much to discuss.`,
            ],
        ]),
    ],
} satisfies ContentPlugin;
