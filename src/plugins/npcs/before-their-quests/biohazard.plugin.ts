import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';
import { tells } from './tells';

/**
 * Biohazard's people, to somebody who has not begun it: Lost City 377's scripts of quest_biohazard and area_ardougne. OSRS's
 * transcripts have the same of Kilron and Omart. Guidor is not here: 377 has no word of his before the quest, and his door is shut.
 *
 * UNVERIFIED (MF-186): the errand boys, Jerico and the king, who say something else in OSRS. A film of 2006 of one of them would settle that one.
 */
export default {
    pluginId: 'rs:before_biohazard',
    hooks: [
        tells(['rs:chancy', 'rs:chancy:339'], `Chancy doesn't feel like talking.`),
        tells(['rs:da_vinci', 'rs:da_vinci:337'], 'Da Vinci does not feel sufficiently moved to talk.'),
        tells(['rs:hops', 'rs:hops:341'], `He isn't in a fit state to talk.`),
        tells('rs:king_lathas', 'The king is too busy to talk.'),
        plainTalk('rs:guidor_s_wife', [npc => [Mood.sad, `Oh dear! Oh dear! I don't have time to chat!`]]),
        plainTalk('rs:jerico', [
            player => [Mood.happy, `Hello.`],
            npc => [Mood.quiz, `Can I help you?`],
            player => [Mood.neutral, `Just passing by.`],
        ]),
        ...[
            ['rs:kilron', `Busy.`],
            ['rs:omart', `Fine thanks.`],
        ].map(([smuggler, answer]) =>
            plainTalk(smuggler, [
                player => [Mood.happy, `Hello there.`],
                npc => [Mood.happy, `Hello.`],
                player => [Mood.quiz, `How are you?`],
                npc => [Mood.neutral, answer],
            ]),
        ),
    ],
} satisfies ContentPlugin;
