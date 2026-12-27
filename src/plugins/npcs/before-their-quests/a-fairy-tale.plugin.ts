import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';
import { oneOf } from './one-of';

/**
 * Zanaris' chef and co-ordinator, to somebody who has not begun A Fairy Tale: OSRS's Transcript:Fairy chef and Transcript:Co-ordinator.
 *
 * UNVERIFIED (MF-188): that OSRS's words are those of 2006, how often each comes, and the faces. A film of 2006 of any of them would settle them.
 */
export default {
    pluginId: 'rs:before_a_fairy_tale',
    hooks: [
        plainTalk('rs:fairy_chef', [
            npc => [Mood.happy, `'Ello, sugar. I'm afraid I can't gossip right now, I've got a cake in the oven.`],
        ]),
        plainTalk('rs:co_ordinator', () =>
            oneOf<DialogueTree>([
                [
                    player => [Mood.quiz, `Hello, what are you doing?`],
                    npc => [
                        Mood.neutral,
                        `Sorry, I don't have time for idle chit-chat, I need to send a fairy to get little Freddies tooth!`,
                    ],
                ],
                [
                    player => [Mood.quiz, `Hello, what are you doing?`],
                    npc => [Mood.neutral, `Sorry, I don't have time to talk, I need to send a Tooth Fairy to visit Sarah-Jane!`],
                ],
                [
                    player => [Mood.quiz, `Hello, what are you doing?`],
                    npc => [
                        Mood.neutral,
                        `Sorry, I don't have time for idle chit-chat, I need to find a Winter Fairy to send to Trollheim!`,
                    ],
                ],
                [
                    player => [Mood.quiz, `Hello, what are you doing?`],
                    npc => [Mood.neutral, `Sorry, I don't have time to stop, I need to send a Weather Fairy off to Etceteria!`],
                ],
                [
                    player => [Mood.quiz, `Hello, what are you doing?`],
                    npc => [Mood.neutral, `Sorry, I don't have time for idle chit-chat, I need to send an Autumn Fairy off to Burthorpe!`],
                ],
            ]),
        ),
    ],
} satisfies ContentPlugin;
