import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The ogres of Jiggig, Zavistic Rarve of the Wizards' Guild and Irwin Feaselbaum by Port Khazard, to somebody who has not begun Zogre Flesh Eaters: OSRS's
 * transcripts, each one's own. Grish, who asks for help, is the quest's.
 *
 * UNVERIFIED (MF-188): that OSRS's words are those of 2006, and the faces. A film of 2006 of any of them would settle them.
 */
const zavistic: DialogueTree = [
    options => [
        `What is there to do in the Wizards' Guild?`,
        [
            player => [Mood.quiz, `What is there to do in the Wizards' Guild?`],
            npc => [
                Mood.happy,
                `This is the finest wizards' establishment in the land. We have magic portals to the other towers of wizardry around Gielinor. We have a particularly wide collection of runes in our rune shop. We sell some of the finest`,
            ],
            npc => [Mood.happy, `mage robes in the land and we have a training area full of zombies for you to practice your magic on.`],
            leadTo(() => zavistic),
        ],
        `What are the requirements to get in the Wizards' Guild?`,
        [
            player => [Mood.quiz, `What are the requirements to get in the Wizards' Guild?`],
            npc => [
                Mood.neutral,
                `You need a magic level of 66, the high magic energy level is too dangerous for anyone below that level.`,
            ],
            leadTo(() => zavistic),
        ],
        `What do you do in the Guild?`,
        [
            player => [Mood.quiz, `What do you do in the Guild?`],
            npc => [
                Mood.neutral,
                `I'm the Grand Secretary for the Wizards' Guild, I have lots of correspondence to keep up with, as well as attending to the discipline of the more problematic guild members.`,
            ],
            leadTo(() => zavistic),
        ],
        `Ok, thanks.`,
        [player => [Mood.neutral, `Ok, thanks.`]],
    ],
];

export default {
    pluginId: 'rs:before_zogre_flesh_eaters',
    hooks: [
        plainTalk('rs:grug', [npc => [Mood.sad, `Ukk...I's dun fer...me's don't feel legsies anymore!`]]),
        plainTalk('rs:pilg', [npc => [Mood.sad, `Dey got me in da belly, mees gutsies feel like had a dead dead dog dinner.`]]),
        plainTalk('rs:uglug_nar', [
            options => [
                `Hey, what's going on here?`,
                [
                    player => [Mood.quiz, `Hey, what's going on here?`],
                    npc => [
                        Mood.sad,
                        `Dem's dead ogre's come out of da ground...dey's makin' da rest of us into sick-uns ...and dead-uns.`,
                    ],
                    player => [Mood.sad, `That doesn't sound good!`],
                    npc => [Mood.neutral, `Grish want's da person go down der - see what's what!`],
                ],
                `What are you selling?`,
                [
                    player => [Mood.quiz, `What are you selling?`],
                    npc => [
                        Mood.neutral,
                        `Me's not got no glug-glugs to sell, yous bring me da sickies glug-glug den me's open da stufsies for ya.`,
                    ],
                ],
                `Ok, thanks.`,
                [player => [Mood.neutral, `Ok, thanks.`]],
            ],
        ]),
        plainTalk('rs:zavistic_rarve', [
            npc => [Mood.angry, `What are you doing bothering me? Don't you think some of us have work to do?`],
            player => [Mood.confused, `I thought you were here to help?`],
            npc => [Mood.neutral, `Well... I am, I suppose, anyway... we're very busy here, hurry up, what do you want?`],
            leadTo(() => zavistic),
        ]),
        plainTalk('rs:irwin_feaselbaum', [
            player => [Mood.quiz, `Hey, what do you do here?`],
            npc => [
                Mood.neutral,
                `I help the main man over there. He can get a bit cantankerous. Every now and then he'll just start attacking people without warning. I act as a sort of home help...`,
            ],
            player => [Mood.quiz, `How do you mean, home help?`],
            npc => [
                Mood.neutral,
                `Well, sometimes he'll fly right off the handle and just start, you know, 'raising the dead' to do his 'bidding'. That kind of activity is just so anti-social, so it tends to attract a lot of hero types, you know!`,
            ],
            player => [Mood.neutral, `Yes, yes, I know the sort...full of themselves aren't they.`],
            npc => [
                Mood.neutral,
                `Exactly! They come in all, 'Have at thee! ' and 'Death to you evil one', it's all a bit too dramatic for me to be honest.`,
            ],
            npc => [
                Mood.neutral,
                `Anyway, he'll often end up getting killed and nothing get's done around the house while he's awaiting his mortal return.`,
            ],
            player => [Mood.quiz, `Mortal return? Sounds interesting.`],
            npc => [Mood.neutral, `Well, it's kind of interesting the first few times, but it's like falling off a bike...`],
            player => [Mood.quiz, `What, you graze your knees a lot?`],
            npc => [
                Mood.neutral,
                `I was going to say that you soon get fed-up with it. I guess it's one of those perks of the job though, ability to raise yourself from the dead.`,
            ],
            npc => [
                Mood.neutral,
                `You'd think he'd do better things with a gift like that, but all he tends to do is get angry at people who come into his house without being invited and then he's off again 'raising the dead'.`,
            ],
        ]),
    ],
} satisfies ContentPlugin;
