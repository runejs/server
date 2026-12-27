import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Two of Brimhaven's, to somebody who has not begun Heroes' Quest: Garv at the door of Scarface Pete's mansion and Grubor in the Black Arm's
 * house (Lost City 377's garv.rs2 and grubor.rs2; OSRS's transcripts match). Grip and Trobert, behind those doors, speak of the quest alone.
 */
export default {
    pluginId: 'rs:before_heroes_quest',
    hooks: [
        plainTalk('rs:garv', [
            npc => [Mood.neutral, `Hello. What do you want?`],
            options => [
                `Can I go in there?`,
                [player => [Mood.quiz, `Can I go in there?`], npc => [Mood.neutral, `No. In there is private.`]],
                `I want for nothing!`,
                [player => [Mood.neutral, `I want for nothing!`], npc => [Mood.neutral, `You're one of a very lucky few then.`]],
            ],
        ]),
        plainTalk('rs:grubor', [player => [Mood.neutral, `Hi.`], npc => [Mood.neutral, `Hi. I'm a little busy right now.`]]),
    ],
} satisfies ContentPlugin;
