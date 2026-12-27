import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';
import { tells } from './tells';

/**
 * Koftik before the Underground Pass and the dark mage in West Ardougne, to somebody who has not begun that quest: Lost City 377's koftik.rs2
 * and darkmage.rs2.
 *
 * UNVERIFIED (MF-186): Koftik has a word for everybody in OSRS. A film of 2006 of him would settle it.
 */
export default {
    pluginId: 'rs:before_the_underground_pass',
    hooks: [
        tells('rs:koftik', `Koftik doesn't seem interested in talking.`),
        plainTalk('rs:dark_mage', [
            player => [Mood.happy, `Hello there.`],
            npc => [Mood.angry, `Why do you interrupt me, traveller?`],
            player => [Mood.neutral, `I'm just looking around.`],
            npc => [Mood.sad, `There's nothing to see here, just despair and death.`],
        ]),
    ],
} satisfies ContentPlugin;
