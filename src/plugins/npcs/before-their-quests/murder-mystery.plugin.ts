import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';
import { tells } from './tells';

/**
 * The Sinclair Mansion's people and the gossip by Seers' Village, to somebody who has not begun Murder Mystery: Lost City 377's scripts of quest_murder,
 * which OSRS's transcripts match. Whether to help the guards is the quest's to ask.
 */
export default {
    pluginId: 'rs:before_murder_mystery',
    hooks: [
        tells(['rs:bob', 'rs:david', 'rs:frank'], 'He is ignoring you.'),
        tells(['rs:anna', 'rs:carol', 'rs:elizabeth', 'rs:mary'], 'She is ignoring you.'),
        plainTalk('rs:guard:812', [
            player => [Mood.neutral, `What's going on here?`],
            npc => [
                Mood.sad,
                `Oh, it's terrible! Lord Sinclair has been murdered and we don't have any clues as to who or why. We're totally baffled!`,
            ],
            npc => [Mood.sad, `If you can help us we will be very grateful.`],
        ]),
        plainTalk('rs:gossip', [
            npc => [Mood.neutral, `There's some kind of commotion up at the Sinclair place I hear. Not surprising all things considered.`],
        ]),
        plainTalk('rs:hobbes', [npc => [Mood.angry, `This is private property! Please leave!`]]),
        plainTalk('rs:louisa', [npc => [Mood.neutral, `I'm far too upset to talk to random people right now.`]]),
        plainTalk('rs:donovan_the_family_handyman', [npc => [Mood.neutral, `I have no interest in talking to gawkers.`]]),
        plainTalk('rs:pierre', [npc => [Mood.neutral, `The guards told me not to talk to anyone.`]]),
        plainTalk('rs:stanford', [npc => [Mood.angry, `Have you no shame? We are all grieving at the moment.`]]),
    ],
} satisfies ContentPlugin;
