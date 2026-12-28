import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Aristarchus in the desert south of Pollnivneach and Lazim by the quarry, to somebody who has not begun Enakhra's Lament: OSRS's Transcript:Aristarchus and
 * Transcript:Enakhra's Lament. Whether to help with the statue is the quest's to ask.
 *
 * UNVERIFIED (MF-188, MF-191): that the words are of 2006 (both games have 11 of its 12 sentences, so of August 2007 or before), and the faces. A film of
 * 2006 of either would settle them.
 */
export default {
    pluginId: 'rs:before_enakhras_lament',
    hooks: [
        plainTalk('rs:aristarchus', [
            npc => [Mood.neutral, `I'm sorry, but I'm currently doing some research. Could you talk to me later, please?`],
            player => [Mood.neutral, `Okay then.`],
        ]),
        plainTalk('rs:lazim', [
            npc => [Mood.happy, `Ah, an adventurer. Could you spare some of your time to help me?`],
            player => [Mood.quiz, `Why, what's the matter?`],
            npc => [Mood.sad, `It's a sorry tale. I was once an accomplished sculptor, you see.`],
            npc => [Mood.sad, `I made statues for the kings, queens and rulers of Gielinor. But then there was the accident...`],
            npc => [Mood.sad, `After that, I could never hold a chisel again.`],
            npc => [
                Mood.happy,
                `But I have been struck by my muse while travelling the desert, and want nothing more than to build a statue in this area.`,
            ],
            npc => [Mood.neutral, `The desert's plain and full of sand, and needs more decoration.`],
            player => [Mood.quiz, `So, what would you need my help with?`],
            npc => [Mood.neutral, `As I said, I can't hold a chisel, but I can guide you in crafting the statue for me.`],
            npc => [Mood.neutral, `I'd need you to quarry the stone for it, as well.`],
            npc => [Mood.quiz, `Well, will you help me with my art?`],
        ]),
    ],
} satisfies ContentPlugin;
