import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The Carnilleans of East Ardougne and those about them, to somebody who has not begun the Hazeel Cult: Lost City 377's scripts of
 * quest_hazeelcult. Whether to help Sir Ceril is the quest's to ask.
 *
 * UNVERIFIED (MF-186): Ceril's words, and the butler's last, are otherwise in OSRS, whose quest was gone over in January 2023. A film of 2006 would
 * settle them. Henryeta, of whom 377 has nothing, is OSRS's (MF-188).
 */
export default {
    pluginId: 'rs:before_the_hazeel_cult',
    hooks: [
        plainTalk('rs:henryeta_carnillean', [
            player => [Mood.neutral, `Hello.`],
            npc => [
                Mood.neutral,
                `Oh, hello. If you wish to look around the Carnillean family home, please refrain from touching anything with those grubby hands of yours.`,
            ],
            player => [Mood.neutral, `Okay...`],
        ]),
        plainTalk('rs:ceril_carnillean', [
            player => [Mood.neutral, `Hello there.`],
            npc => [
                Mood.angry,
                `Blooming, thieving, weirdo cultists! Why don't they leave me alone? String 'em all up, that's what I say!`,
            ],
            options => [
                `What's wrong?`,
                [
                    player => [Mood.quiz, `What's wrong?`],
                    npc => [Mood.angry, `It's those blooming cultists from the forest! Those freaks keep breaking into my house!`],
                    player => [Mood.quiz, `Have they taken much?`],
                    npc => [
                        Mood.angry,
                        `They first broke in months ago and stole a suit of armour. The strange thing is that they've broken in four more times since but taken nothing.`,
                    ],
                    player => [Mood.quiz, `And you are...?`],
                    npc => [
                        Mood.angry,
                        `Why, I am Sir Ceril Carnillean! We really are quite a famous bloodline... who've played a vital role in the politics of Ardougne for many generations.`,
                    ],
                    npc => [
                        Mood.angry,
                        `Perhaps you would be able to assist me in returning the stolen armour? For a modest cash reward of course!`,
                    ],
                ],
                `You probably deserve it.`,
                [
                    player => [Mood.neutral, `You probably deserve it.`],
                    npc => [
                        Mood.angry,
                        `And who are YOU to judge ME? Hmmm. You look like a peasant anyway. I'm wasting my time talking to you.`,
                    ],
                ],
                `You seem uptight, I'll leave you alone.`,
                [
                    player => [Mood.neutral, `You seem uptight. I'll leave you alone.`],
                    npc => [Mood.neutral, `Yes, I doubt you could help anyway.`],
                ],
            ],
        ]),
        plainTalk('rs:butler_jones', [
            player => [Mood.neutral, `Hello there.`],
            npc => [Mood.neutral, `Hello. How are you today?`],
            player => [Mood.neutral, `Good thank you, and yourself?`],
            npc => [Mood.neutral, `Fine and dandy.`],
        ]),
        plainTalk('rs:guard:887', [
            player => [Mood.neutral, `Hello.`],
            npc => [
                Mood.neutral,
                `Hello there. I haven't seen you around here before. If you've come to admire the Carnillean family home I must warn you not to cause any trouble.`,
            ],
            npc => [
                Mood.neutral,
                `Due to recent criminal activities against such prominent Ardougnians, I have been sent here on special guard duty to ensure the Carnilleans' security.`,
            ],
            npc => [
                Mood.neutral,
                `Anyone caught interfering with the person or possessions of any Carnilleans will be taken to jail so quickly that their feet won't even touch the floor!`,
            ],
            player => [Mood.confused, `Well, I wasn't actually planning on doing anything like that...`],
            npc => [Mood.neutral, `Glad to hear it. Let's keep it that way, hmmm?`],
        ]),
        plainTalk('rs:philipe_carnillean', [
            player => [Mood.neutral, `Hello there.`],
            npc => [Mood.quiz, `What have you brought me? I want some more toys!`],
            player => [Mood.neutral, `I'm afraid I don't have any toys.`],
            npc => [Mood.angry, `TOYS! I WANT TOYS!`],
        ]),
        plainTalk('rs:claus_the_chef', [
            player => [Mood.neutral, `Hello there.`],
            npc => [Mood.neutral, `Sorry! Can't stop to chat! You would be AMAZED at how many meals this family gets through daily!`],
        ]),
    ],
} satisfies ContentPlugin;
