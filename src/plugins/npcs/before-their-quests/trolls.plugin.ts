import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The trolls of the stronghold who talk, to somebody who has not begun Troll Romance: Lost City 377's aga.rs2, arrg.rs2 and ug.rs2, which OSRS's transcripts match. Godric is not here, whose lines are Troll Stronghold's, nor Burntmeat, whose are Eadgar's Ruse's.
 */
export default {
    pluginId: 'rs:before_the_trolls_quests',
    hooks: [
        plainTalk('rs:aga', [npc => [Mood.angry, `What man-thing want?`], player => [Mood.neutral, `Errr... I've got to go.`]]),
        plainTalk('rs:arrg', [npc => [Mood.angry, `Aaaarrrrrghhh!`], player => [Mood.scared, `O-oh, he seems cheesed off...`]]),
        plainTalk('rs:ug', [text => `He doesn't look like he feels like talking.`]),
    ],
} satisfies ContentPlugin;
