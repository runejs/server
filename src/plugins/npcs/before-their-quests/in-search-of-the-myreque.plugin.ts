import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Vanstrom Klause in Canifis' inn and Cyreg Paddlehorn by his boats in Mort Myre, to somebody who has not begun In Search of the Myreque: OSRS's Transcript:In
 * Search of the Myreque and Transcript:Cyreg Paddlehorn. Of Curpile Fyod there is nothing before the quest, and to take the weapons is the quest's to ask.
 *
 * UNVERIFIED (MF-188, MF-191): that the words are of 2006, and the faces. A film of 2006 of either would settle them.
 */
export default {
    pluginId: 'rs:before_in_search_of_the_myreque',
    hooks: [
        plainTalk('rs:cyreg_paddlehorn', [
            npc => [
                Mood.neutral,
                `Hello there friend. I'm afraid all boat rides are out of service due to the high ghast activity in Mort Myre.`,
            ],
        ]),
        plainTalk('rs:vanstrom_klause', [
            npc => [Mood.happy, `Hello there. The name's Vanstrom Klause. How goes it stranger?`],
            player => [Mood.happy, `Quite well, thanks for asking. How about you?`],
            npc => [
                Mood.sad,
                `Hmm, well, I am a little concerned about some friends of mine. They're in dire need of some assistance, but I'm at a loss as to how I can help them.`,
            ],
            player => [Mood.quiz, `What friends are these?`],
            npc => [
                Mood.sad,
                `It's a personal tragedy that I have yet to meet them in the flesh. But their exploits make mouth watering stories... The real meat and drink of high adventure and daring... So they say.`,
            ],
            player => [
                Mood.quiz,
                `What does that mean exactly? I mean, I have some stories. I'm quite a hero myself, you may actually be talking about me?`,
            ],
            npc => [
                Mood.neutral,
                `They're a group of rebels fighting against the vampyres that rule over Morytania. They're known as the Myreque. Some people call them terrorists while others call them freedom fighters!`,
            ],
            player => [Mood.quiz, `I see. And you want to help them?`],
            npc => [
                Mood.neutral,
                `Of course. I'm a big fan of their cause. I was hoping to supply them with some new weapons. Alas, I find that I'm rather lacking in ability when it comes to this kind of thing!`,
            ],
        ]),
    ],
} satisfies ContentPlugin;
