import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Councillor Halgrive before East Ardougne's church, and Farmer Brumty in the north, to somebody who has not begun Sheep Herder: Lost City 377's
 * councillor_halgrive.rs2 and farmer_brumty.rs2. Whether to take the work on is the quest's to ask.
 *
 * UNVERIFIED (MF-186): OSRS has a question more of the councillor, whether it is the plague at all. A film of 2006 of him would settle it.
 */
export default {
    pluginId: 'rs:before_sheep_herder',
    hooks: [
        plainTalk('rs:councillor_halgrive', [
            player => [Mood.neutral, `Hello. How are you?`],
            npc => [Mood.sad, `I've been better.`],
            options => [
                `What's wrong?`,
                [
                    player => [Mood.quiz, `What's wrong?`],
                    npc => [
                        Mood.confused,
                        `You may or may not be aware, but a plague has spread across West Ardougne. Now, so far, our efforts to contain it have been largely successful, for the most part.`,
                    ],
                    npc => [
                        Mood.confused,
                        `However, four sheep recently escaped from a farm near the city. When they were found, we noticed that they were strangely discoloured, so we asked the mourners to examine them.`,
                    ],
                    npc => [Mood.sad, `They believe that the sheep have become infected with the plague.`],
                    npc => [
                        Mood.confused,
                        `As the councillor responsible for public health and safety here in East Ardougne, I am looking for someone to herd these sheep into a safe enclosure, kill them quickly and cleanly and then dispose of the remains hygienically in a special incinerator.`,
                    ],
                    npc => [
                        Mood.neutral,
                        `Unfortunately nobody wants to risk catching the plague, and I am unable to find someone willing to undertake this mission for me.`,
                    ],
                ],
                `That's life for you.`,
                [
                    player => [Mood.neutral, `That's life for you.`],
                    npc => [Mood.sad, `That's what concerns me... There might not be much life around here soon.`],
                ],
            ],
        ]),
        plainTalk('rs:farmer_brumty', [
            player => [Mood.neutral, `Hello there.`],
            npc => [Mood.sad, `I have all the bad luck. My sheep all run off somewhere, and then those mourners tell me they're infected!`],
            player => [Mood.neutral, `Well, I hope things start to look up for you.`],
        ]),
    ],
} satisfies ContentPlugin;
