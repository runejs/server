import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Bill Teach in Port Phasmatys' inn, to somebody who has not begun Cabin Fever: OSRS's Transcript:Bill Teach. Whether to be a pirate is the quest's to ask.
 *
 * UNVERIFIED (MF-188): that the words are of 2006, and the faces. A film of 2006 of him would settle them.
 */
export default {
    pluginId: 'rs:before_cabin_fever',
    hooks: [
        plainTalk('rs:bill_teach', ({ appearance }) => [
            npc => [Mood.angry, `Mumblelandlubbermumblemumble...`],
            player => [Mood.happy, `Hello!`],
            npc => [Mood.angry, `What right have ye to be so happy, landlubber?`],
            player => [Mood.neutral, `Well it is quite a nice day.`],
            npc => [Mood.neutral, `Aye, that it is.`],
            npc => [
                Mood.sad,
                `Will ye forgive an old sailor his temper ${appearance.gender === 1 ? 'lass' : 'lad'}? I'm in dire straits indeed.`,
            ],
            player => [Mood.quiz, `What's the problem? I may be able to help.`],
            npc => [
                Mood.sad,
                `I dunno, ${appearance.gender === 1 ? 'lass' : 'lad'}, I need a pirate to help me with my problem, but none will sail with me.`,
            ],
            npc => [Mood.quiz, `Well, ye look like ye might have the right stuff, tell me would ye like te be a pirate?`],
        ]),
    ],
} satisfies ContentPlugin;
