import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The Bandit Camp's bandits, and the Archaeologist of the Bedabin camp, whom OSRS now calls Asgarnia Smith: OSRS's Transcript:Bandit (Bandit Camp) and
 * Transcript:Asgarnia Smith, in what the one says to those he will not have for Desert Treasure, which is how it is for everybody as yet. Of the camp's
 * barman and of Malak there is nothing before the quest.
 *
 * UNVERIFIED (MF-188): that OSRS's words are those of 2006, and the faces. A film of 2006 of any of them would settle them.
 */
export default {
    pluginId: 'rs:before_desert_treasure',
    hooks: [
        plainTalk(
            ['rs:bandit:1926', 'rs:bandit:1927', 'rs:bandit:1928', 'rs:bandit:1929', 'rs:bandit:1930', 'rs:bandit:1931'],
            [npc => [Mood.angry, `Get out of this village. You are not welcome here.`]],
        ),
        plainTalk('rs:archaeologist', [player => [Mood.happy, `Hello there.`], text => `He seems to be lost in his own thoughts...`]),
    ],
} satisfies ContentPlugin;
