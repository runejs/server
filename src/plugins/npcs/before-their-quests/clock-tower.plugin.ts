import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Brother Kojo in the Clock Tower, to somebody who has not begun its quest: Lost City 377's brother_kojo.rs2; OSRS's transcript matches, but for its own
 * "Start the quest?". Whether to help him is the quest's to ask.
 */
const asks: DialogueTree = [
    options => [
        `How much reward are we talking?`,
        [
            player => [Mood.neutral, `So... how much reward are we talking then?`],
            npc => [
                Mood.neutral,
                `Well, I'm only a monk so I'm not exactly rich, but I assure you I will give you a fair reward for the time spent assisting me in repairing the clock.`,
            ],
            leadTo(() => asks),
        ],
        `Not now old monk.`,
        [player => [Mood.neutral, `Not now old monk.`], npc => [Mood.sad, `OK then. Come back and let me know if you change your mind.`]],
    ],
];

export default {
    pluginId: 'rs:before_clock_tower',
    hooks: [
        plainTalk('rs:brother_kojo', [
            player => [Mood.neutral, `Hello monk.`],
            npc => [Mood.quiz, `Hello adventurer. My name is Brother Kojo. Do you happen to know the time?`],
            player => [Mood.sad, `No, sorry, I don't`],
            npc => [
                Mood.neutral,
                `Exactly! This clock tower has recently broken down, and without it nobody can tell the correct time. I must fix it before the town people become too angry!`,
            ],
            npc => [Mood.quiz, `I don't suppose you could assist me in the repairs? I'll pay you for your help.`],
            leadTo(() => asks),
        ]),
    ],
} satisfies ContentPlugin;
