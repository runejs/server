import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Irena by the Shantay Pass, who has lost her daughter: OSRS's Transcript:The Tourist Trap, as the quest was reworked on 30 October 2006
 * (its Irena page). Whether to look for Ana is the quest's to ask.
 *
 * UNVERIFIED (MF-186): that these words came with the rework, and the faces, which are Lost City 377's for the lines it has too. A film
 * after that day would settle both.
 */
const gone: DialogueTree = [
    player => [Mood.neutral, `When did she go into the desert?`],
    npc => [Mood.sad, `*Sob* she went in there just a few days ago, *Sob* she said she would be back yesterday.`],
    npc => [Mood.sad, `*Sob* And she's not...`],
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
    ],
} satisfies ContentPlugin;
