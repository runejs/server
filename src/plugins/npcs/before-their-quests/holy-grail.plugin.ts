import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Brother Galahad in his house west of McGrubor's Wood, to somebody who has not begun the Holy Grail: a cup of tea whatever he is asked. Lost City
 * 377's brother_galahad.rs2; OSRS's Transcript:Galahad matches.
 */
const TEA = 'rs:cup_of_tea:1978';

const talk: DialogueTree = [
    npc => [Mood.neutral, `Welcome to my home. It's rare for me to have guests! Would you like a cup of tea? I'll just put the kettle on.`],
    text => `Brother Galahad hangs a kettle over the fire.`,
    options => [
        `Are you any relation to Sir Galahad?`,
        [
            player => [Mood.quiz, `Are you any relation to Sir Galahad?`],
            npc => [Mood.neutral, `I AM Sir Galahad.`],
            npc => [
                Mood.neutral,
                `Although I've retired as a Knight, and now live as a solitary monk. Also, I prefer to be known as brother rather than sir now. Half a moment, your cup of tea is ready.`,
            ],
        ],
        `Do you get lonely out here on your own?`,
        [
            player => [Mood.neutral, `Do you get lonely out here on your own?`],
            npc => [
                Mood.neutral,
                `Sometimes I do, yes. Still not many people to share my solidarity with, as most of the religious men around here are worshippers of Saradomin. Half a moment, your cup of tea is ready.`,
            ],
        ],
    ],
];

export default {
    pluginId: 'rs:before_the_holy_grail',
    hooks: [
        plainTalk('rs:galahad', talk, async ({ player }) => {
            giveOrDrop(player, { itemId: gameId(TEA), amount: 1 });
            await dialogue([player], [text => `Sir Galahad gives you a cup of tea.`]);
        }),
    ],
} satisfies ContentPlugin;
