import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The foresters at the edge of the Kharazi Jungle, to somebody who has not begun Legends' Quest: Lost City 377's jungle_forester.rs2.
 *
 * UNVERIFIED (MF-186): OSRS tells it in other words throughout. A film of 2006 of one of them would settle it.
 */
const HOW = `How do I get into the Kharazi Jungle?`;
const WHAT = `What do you do here?`;
const WHO = `Who are you?`;
const THANKS = `Ok thanks.`;

const thanks: DialogueTree = [player => [Mood.neutral, THANKS], npc => [Mood.neutral, `You're welcome! See you around...`]];

const how: DialogueTree = [
    player => [Mood.neutral, HOW],
    npc => [
        Mood.neutral,
        `Well, I've not managed it yet but I heard that someone managed to find a way in. But they only just managed to escape the jungle with their lives.`,
    ],
    npc => [Mood.neutral, `Apparently he was on a mission to map the area. How foolish is that?`],
    options => [
        `So someone managed to get into the jungle?`,
        [
            player => [Mood.neutral, `So someone managed to get into the Jungle?`],
            npc => [
                Mood.neutral,
                `Yes, he said he was from some place... near the Sorcerer's Tower. Mentioned something about a legend? It meant nothing to me though.`,
            ],
            options => [HOW, [leadTo(() => how)], WHAT, [leadTo(() => what)], THANKS, thanks],
        ],
        WHAT,
        [leadTo(() => what)],
        THANKS,
        thanks,
    ],
];

const what: DialogueTree = [
    player => [Mood.neutral, WHAT],
    npc => [
        Mood.neutral,
        `I'm a forester, and I specialise in exotic woods. I've not managed to penetrate the Kharazi Jungle very far but I have found some interesting tree specimens.`,
    ],
    npc => [
        Mood.neutral,
        `If you do happen to get into the Kharazi Jungle, do come and let me know. I'd love to be able to safely navigate my own way in and out.`,
    ],
    options => [HOW, [leadTo(() => how)], WHO, [leadTo(() => who)], THANKS, thanks],
];

const who: DialogueTree = [
    player => [Mood.neutral, WHO],
    npc => [Mood.neutral, `I'm a jungle forester. Names mean little in this part of the world.`],
    options => [WHAT, [leadTo(() => what)], HOW, [leadTo(() => how)]],
];

export default {
    pluginId: 'rs:before_legends_quest',
    hooks: [
        plainTalk(
            ['rs:jungle_forester', 'rs:jungle_forester:402'],
            [
                npc => [Mood.neutral, `Hello friend. You're a long way from civilisation!`],
                options => [WHAT, [leadTo(() => what)], HOW, [leadTo(() => how)], WHO, [leadTo(() => who)]],
            ],
        ),
    ],
} satisfies ContentPlugin;
