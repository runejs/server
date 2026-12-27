import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Hammerspike's gang in the Dwarven Mine and Phantuwti of Seers' Village, to somebody who has not begun One Small Favour: OSRS's Transcript:Hammerspike
 * Stoutbeard, Transcript:Dwarf gang member and Transcript:Phantuwti Fanstuwi Farsight.
 *
 * UNVERIFIED (MF-188): that OSRS's words are those of 2006, and the faces. A film of 2006 of any of them would settle them.
 */
const gangMember: DialogueTree = [
    options => [
        `Who are you?`,
        [
            player => [Mood.quiz, `Who are you?`],
            npc => [
                Mood.shifty,
                `I'm nobody you need to worry about...who are you? Why are you asking so many questions? Are you with the Varrock guards?`,
            ],
            leadTo(() => gangMember),
        ],
        `What're you doing here?`,
        [
            player => [Mood.quiz, `What're you doing here?`],
            npc => [
                Mood.neutral,
                `Well, as if it's any of your business, I'm an associate of Hammerspike. He's a great dwarf you know. You could learn a lot from a dwarf like him.`,
            ],
            leadTo(() => gangMember),
        ],
        `Who do you work for?`,
        [
            player => [Mood.quiz, `Who do you work for?`],
            npc => [Mood.shifty, `I have an ongoing contract with Hammerspike, when he gives the word, the hammer starts flying.`],
            leadTo(() => gangMember),
        ],
        `Ok, thanks.`,
        [player => [Mood.neutral, `Okay, thanks.`]],
    ],
];

const phantuwti: DialogueTree = [
    options => [
        `Hello, what is this place?`,
        [
            player => [Mood.quiz, `Hello, what is this place?`],
            npc => [
                Mood.happy,
                `This is Seers Village! We're an organisation of mystically gifted people with the power of foresight...we see things that have yet to come to pass.`,
            ],
            leadTo(() => phantuwti),
        ],
        `What do you do here?`,
        [
            player => [Mood.quiz, `What do you do here?`],
            npc => [
                Mood.neutral,
                `A lot of our time is spent addressing everyday sorts of things, plus we meditate a lot and enhance our powers of mystical foresight.`,
            ],
            leadTo(() => phantuwti),
        ],
        `Do you have any quests?`,
        [
            player => [Mood.quiz, `Do you have any quests?`],
            npc => [Mood.neutral, `Unfortunately no, sorry, but if adventure is what you seek, try checking through your quest list!`],
            leadTo(() => phantuwti),
        ],
        `Ok, thanks.`,
        [player => [Mood.neutral, `Ok, thanks.`]],
    ],
];

export default {
    pluginId: 'rs:before_one_small_favour',
    hooks: [
        plainTalk(
            ['rs:dwarf_gang_member', 'rs:dwarf_gang_member:1796', 'rs:dwarf_gang_member:1797'],
            [npc => [Mood.angry, `Yeah...whada you want?`], leadTo(() => gangMember)],
        ),
        plainTalk('rs:hammerspike_stoutbeard', [npc => [Mood.angry, `You looking at me? I don't see nobody else here!`]]),
        plainTalk('rs:phantuwti_fanstuwi_farsight', [leadTo(() => phantuwti)]),
    ],
} satisfies ContentPlugin;
