import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { type TalkHook, plainTalk } from '../talk/plain-talk';

/**
 * Rat catchers and the keepers of their pits, to somebody who has not begun Ratcatchers. OSRS has since given them other words, and its
 * transcripts keep the older ones as "historical dialogue": those are here. The rat pits' own people are not, nobody getting to them yet;
 * nor what Pox says to the wearer of a catspeak amulet, which is Icthlarin's Little Helper's.
 *
 * UNVERIFIED (MF-188): the faces; and that Phingspet begins the sisters' talk with the same words as Grimesquit does. A film of 2006 of any of
 * them would settle them.
 */
const SISTERS = ['rs:grimesquit', 'rs:phingspet'];

const sistersGrime: DialogueTree = [
    grimesquit => [Mood.quiz, `What's you want?`],
    phingspet => [Mood.quiz, `Ya what's zey want?`],
    grimesquit => [Mood.neutral, `I don't know it's why I is asking 'em.`],
    phingspet => [Mood.neutral, `Why do we care what zey wants let's get back to rat splattin'.`],
    grimesquit => [Mood.happy, `Ya good plan.`],
    player => [Mood.confused, `Em... Ahemm.. Excuse me?`],
];

const talkToASister: TalkHook = {
    ...plainTalk(SISTERS, []),
    handler: async ({ player }) => {
        await dialogue([player, { npc: 'rs:grimesquit', key: 'grimesquit' }, { npc: 'rs:phingspet', key: 'phingspet' }], sistersGrime);
    },
};

export default {
    pluginId: 'rs:before_ratcatchers',
    hooks: [
        plainTalk('rs:the_face', [player => [Mood.happy, `Hello.`], text => `She looks through you as if you don't exist.`]),
        talkToASister,
        plainTalk('rs:hooknosed_jack', [
            player => [Mood.happy, `Hello.`],
            npc => [Mood.quiz, `What?`],
            npc => [Mood.neutral, `Actually I've got no time for this. I don't want to talk to you.`],
        ]),
        plainTalk('rs:pox', [player => [Mood.happy, `Hi cat!`], npc => [Mood.neutral, `Miaooow!`]]),
        plainTalk('rs:jimmy_dazzler', ({ username }) => [
            npc => [Mood.quiz, `What's your name and your business here?`],
            player => [Mood.neutral, `My name is ${username}, and I have a couple of questions for you.`],
            npc => [Mood.neutral, `No.`],
            player => [Mood.quiz, `What do you mean by no?`],
            npc => [
                Mood.neutral,
                `That just isn't the ticket. I don't know you nor I will not answer any questions. Now get gone from here, you'll attract unwanted attention to me.`,
            ],
            player => [Mood.neutral, `As if those 'clothes' you're wearing wouldn't do that already.`],
        ]),
        plainTalk('rs:smokin_joe', [
            player => [Mood.happy, `Hello!`],
            player => [Mood.neutral, `Hey!`],
            player => [Mood.angry, `Yo, shortstuff!`],
            text => `Despite your wild articulations and gesticulations you fail to catch Joe's attention.`,
        ]),
    ],
} satisfies ContentPlugin;
