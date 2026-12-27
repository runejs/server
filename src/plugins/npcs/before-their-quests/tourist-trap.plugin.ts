import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Irena by the Shantay Pass, who has lost her daughter, and Al Shabim of the Bedabin, to somebody who has not begun The Tourist Trap: OSRS's transcripts,
 * as the quest was reworked on 30 October 2006 (its Irena page); Lost City 377 has the same of Al Shabim. Whether to look for Ana is the quest's to ask.
 * The camp's people are not here, whom nobody gets to before it, but for the captain outside the gate (377's mercenary_captain.rs2).
 *
 * UNVERIFIED (MF-186): that these words came with the rework, and the faces, which are Lost City 377's for the lines it has too. A film
 * after that day would settle both.
 */
const gone: DialogueTree = [
    player => [Mood.neutral, `When did she go into the desert?`],
    npc => [Mood.sad, `*Sob* she went in there just a few days ago, *Sob* she said she would be back yesterday.`],
    npc => [Mood.sad, `*Sob* And she's not...`],
];

const WHAT_PLACE = `What is this place?`;
const WHAT_TO_DO = `What is there to do around here?`;
const okay: DialogueTree = [player => [Mood.neutral, `Okay Thanks!`], npc => [Mood.neutral, `Good day Effendi!`]];
const whatToDo: DialogueTree = [
    player => [Mood.neutral, WHAT_TO_DO],
    npc => [
        Mood.neutral,
        `Well, we are all very busy most of the time, tending to the pineapples. They are grown in a secret location, to stop thieves from raiding our most precious prize.`,
    ],
];
const whatPlace: DialogueTree = [
    player => [Mood.neutral, WHAT_PLACE],
    npc => [
        Mood.neutral,
        `This is the home of the Bedabin. We're a peaceful tribe of desert dwellers. Some idiots call us 'Tenti's', a childish name borne of ignorance.`,
    ],
    npc => [
        Mood.neutral,
        `We're renowned for surviving in the harshest desert climate. We also grow the 'Bedabin ambrosia.'... A pineapple of such delicious sumptiousness that it defies description.`,
    ],
    npc => [Mood.neutral, `Take a look around our camp if you like!`],
    options => [`Okay Thanks!`, okay, WHAT_TO_DO, whatToDo],
];

export default {
    pluginId: 'rs:before_the_tourist_trap',
    hooks: [
        plainTalk('rs:irena', [
            text => `Irena seems to be very upset and cries as you approach her.`,
            npc => [Mood.sad, `Boo hoo! Oh dear, my only daughter....`],
            options => [
                `What's the matter?`,
                [
                    player => [Mood.neutral, `What's the matter?`],
                    npc => [
                        Mood.sad,
                        `Oh dear... my daughter, Ana, has gone missing in the desert. I fear that she is lost, or perhaps... *sob* even worse.`,
                    ],
                    ...gone,
                ],
                `Cheer up, it might never happen.`,
                [
                    player => [Mood.neutral, `Cheer up, it might never happen.`],
                    npc => [
                        Mood.sad,
                        `It may already have happened you thoughtless oaf! My daughter, Ana, has gone missing in the desert. I fear that she is lost, or perhaps... *sob* even worse.`,
                    ],
                    ...gone,
                ],
            ],
        ]),
        plainTalk('rs:mercenary_captain', [npc => [Mood.angry, `Move along now... we've had enough of your sort!`]]),
        plainTalk('rs:al_shabim', [
            npc => [Mood.neutral, `Hello Effendi!`],
            npc => [Mood.neutral, `I am Al Shabim, greetings on behalf of the Bedabin nomads.`],
            options => [
                `Who are you?`,
                [
                    player => [Mood.quiz, `Who are you?`],
                    npc => [Mood.happy, `I am Al Shabim Effendi! I am the leader of the Bedabin peoples!`],
                    options => [`Okay thanks!`, okay, WHAT_TO_DO, whatToDo, WHAT_PLACE, whatPlace],
                ],
                WHAT_PLACE,
                whatPlace,
            ],
        ]),
    ],
} satisfies ContentPlugin;
