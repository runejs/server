import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The council's workman at the bridge to Rellekka, who talks of nothing but beer. Everybody in the town speaks in the quest itself
 * (quests/the-fremennik-trials), which also has what he gives for one. Lost City 289's words, and OSRS's.
 *
 * UNVERIFIED (MF-188): that they are those of 2006, and the faces. A film of 2006 of somebody at the bridge would settle them.
 */
const askingForBeer: DialogueTree = [
    text => `The workman winks at you`,
    npc => [
        Mood.neutral,
        `Just make sure yer don't get me none of that non alcoholic rubbish from that poison salesman guy at the tavern!`,
    ],
];

export default {
    pluginId: 'rs:before_the_fremennik_trials',
    hooks: [
        plainTalk('rs:council_workman', [
            player => [Mood.happy, `Hello.`],
            npc => [Mood.happy, `How do. You planning on crossing this here bridge and heading up to Rellekka then?`],
            options => [
                `Yes`,
                [
                    player => [Mood.neutral, `Yes, actually I was.`],
                    npc => [
                        Mood.neutral,
                        `Aye, 'tis a good thing we fixed this 'ere bridge, I reckon. You best be careful up there. Them Fremenniks are odd 'uns.`,
                    ],
                    player => [Mood.quiz, `So you fixed this bridge yourself?`],
                    npc => [
                        Mood.neutral,
                        `Aye, that I did. 'Twas real thirsty work too. If only some kind stranger would buy us a bit of beer to sup, eh?`,
                    ],
                    npc => [Mood.happy, `What with that inn at seers so close by and all, eh?`],
                    leadTo(() => askingForBeer),
                ],
                `No`,
                [
                    player => [Mood.neutral, `I wasn't planning on it, no.`],
                    npc => [
                        Mood.neutral,
                        `Aye, that's what I told t'gaffer. Nobody wants to go up and hang out with a buncha dumb barbarians when there's a perfectly good inn to sup in, in t'seers village.`,
                    ],
                    npc => [
                        Mood.happy,
                        `Ain't much better in life than having a nice cold beer to sup on a hot day like this, eh? Better'n fixing bridges, eh?`,
                    ],
                    leadTo(() => askingForBeer),
                ],
            ],
        ]),
    ],
} satisfies ContentPlugin;
