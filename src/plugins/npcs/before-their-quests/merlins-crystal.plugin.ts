import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/** The Lady of the Lake south of Taverley, to somebody who seeks no sword of her: Lost City 377's lady_of_the_lake.rs2; OSRS's transcript matches. */
export default {
    pluginId: 'rs:before_merlins_crystal',
    hooks: [
        plainTalk('rs:lady_of_the_lake', ({ appearance }) => [
            npc => [Mood.neutral, `Good day to you ${appearance.gender === 0 ? 'sir' : 'madam'}.`],
            options => [
                `Who are you?`,
                [player => [Mood.neutral, `Who are you?`], npc => [Mood.neutral, `I am the Lady of the Lake.`]],
                `Good day.`,
                [player => [Mood.neutral, `Good day.`]],
            ],
        ]),
    ],
} satisfies ContentPlugin;
