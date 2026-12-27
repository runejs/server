import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The Bandit Camp's bandits, to somebody who has not begun Desert Treasure: OSRS's Transcript:Bandit (Bandit Camp).
 *
 * UNVERIFIED (MF-188): that the words are of 2006, and the face. A film of 2006 of one talked to would settle them.
 */
export default {
    pluginId: 'rs:before_desert_treasure',
    hooks: [
        plainTalk(
            ['rs:bandit:1926', 'rs:bandit:1927', 'rs:bandit:1928', 'rs:bandit:1929', 'rs:bandit:1930', 'rs:bandit:1931'],
            [npc => [Mood.angry, `Get out of this village. You are not welcome here.`]],
        ),
    ],
} satisfies ContentPlugin;
