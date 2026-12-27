import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The trolls of the stronghold who talk, to somebody who has begun neither Eadgar's Ruse nor Troll Romance: Lost City 377's eadgar_troll_chief_cook.rs2,
 * aga.rs2, arrg.rs2 and ug.rs2, which OSRS's transcripts match. Godric is not here, whose lines are Troll Stronghold's.
 */
export default {
    pluginId: 'rs:before_the_trolls_quests',
    hooks: [
        plainTalk('rs:burntmeat', [
            player => [Mood.neutral, `Er, hi.`],
            npc => [Mood.happy, `Hmm? What human do in troll kitchen? Burntmeat tired of cooking goats. Human look tasty.`],
            player => [Mood.scared, `Oh, you don't want to eat me! I'm a tough, hardened adventurer, not tender or tasty at all!`],
            npc => [Mood.neutral, `Hmm. Burntmeat think you probably right. What human doing here?`],
            player => [Mood.neutral, `Nothing. I was just leaving.`],
        ]),
        plainTalk('rs:aga', [npc => [Mood.angry, `What man-thing want?`], player => [Mood.neutral, `Errr... I've got to go.`]]),
        plainTalk('rs:arrg', [npc => [Mood.angry, `Aaaarrrrrghhh!`], player => [Mood.scared, `O-oh, he seems cheesed off...`]]),
        plainTalk('rs:ug', [text => `He doesn't look like he feels like talking.`]),
    ],
} satisfies ContentPlugin;
