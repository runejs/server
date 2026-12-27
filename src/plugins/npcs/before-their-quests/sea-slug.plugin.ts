import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Caroline on the shore by Witchaven, to somebody who has not begun Sea Slug: Lost City 377's caroline.rs2, which OSRS's transcript matches. Whether to
 * look for her husband is the quest's to ask, and the platform's own people are not here: nobody is taken there before it.
 */
export default {
    pluginId: 'rs:before_sea_slug',
    hooks: [
        plainTalk('rs:caroline', [
            player => [Mood.happy, `Hello there.`],
            npc => [Mood.sad, `Is there any chance you could help me?`],
            player => [Mood.quiz, `What's wrong?`],
            npc => [Mood.neutral, `It's my husband, he works on a fishing platform. Once a month he takes our son, Kennith, out with him.`],
            npc => [Mood.confused, `They usually write to me regularly, but I've heard nothing all week. It's very strange.`],
            player => [Mood.neutral, `Maybe the post was lost!`],
            npc => [
                Mood.confused,
                `Maybe, but no-one's heard from the other fishermen on the platform. Their families are becoming quite concerned.`,
            ],
            npc => [Mood.quiz, `Is there any chance you could visit the platform and find out what's going on?`],
        ]),
    ],
} satisfies ContentPlugin;
