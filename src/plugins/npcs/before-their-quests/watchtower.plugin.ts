import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import { type TalkHook, plainTalk } from '../talk/plain-talk';
import { tells } from './tells';

/**
 * The wizards of Yanille's Watchtower and the ogres about it, to somebody who has not begun Watch Tower. The ogres' words are Lost City 377's
 * (quest_itwatchtower, area_yanille). The wizard's are OSRS's Transcript:Watchtower Wizard: the ladder at the tower's top is another one in our cache
 * than in 377, and Jagex's names have it for the quest's own going-over (qip_watchtower_ladder_top). Whether to be of help is the quest's to ask,
 * and the two ways to refuse are 377's, as OSRS has its own "Start the quest?" there.
 *
 * Not here: the guards at Gu'Tanoth's gates and wall (858 to 860), who throw out whom they speak to; ours let everybody by until the quest is built.
 *
 * UNVERIFIED (MF-186): that the wizard's words changed with the ladder, and the faces of his first five lines, which 377 has not. A film of late 2006 would
 * settle both.
 */
const KILLER = `I am an ogre killer come to destroy you!`;
const PASSAGE = `I seek passage into the skavid caves.`;
/** The guards in Gu'Tanoth's streets, who fight whoever dares them, and give their riddle to everybody. */
const cityGuardsTalk: TalkHook = {
    ...plainTalk('rs:city_guard', []),
    handler: async ({ player, npc }) => {
        let isDared = false;
        const heard = await dialogue(
            [player, { npc, key: 'npc' }],
            [
                npc => [Mood.angry, `Grrrr, what business you got here?`],
                player => [Mood.neutral, `I am on an errand.`],
                npc => [Mood.confused, `So what you want with me?`],
                options => [
                    KILLER,
                    [
                        player => [Mood.happy, KILLER],
                        npc => [Mood.angry, `I would like to see you try!`],
                        execute(() => {
                            isDared = true;
                        }),
                    ],
                    PASSAGE,
                    [
                        player => [Mood.neutral, PASSAGE],
                        npc => [Mood.quiz, `Is that so... You humour me small thing. Answer this riddle and I will help you...`],
                        npc => [
                            Mood.neutral,
                            `I want you to bring me an item: I will give you all the letters of this item, you work out what it is...`,
                        ],
                        npc => [
                            Mood.neutral,
                            `My first is in days, but not in years,\nMy second is in evil, and also in tears,\nMy third is in all, but not in none,\nMy fourth is in hot, but not in sun.`,
                        ],
                        npc => [
                            Mood.neutral,
                            `My fifth is in heaven, and also in hate,\nMy sixth is in fearing, but not in fate,\nMy seventh is in plush, but not in place.`,
                        ],
                        npc => [Mood.neutral, `My eighth is in nine, but not in eight,\nMy last is in earth, and also in great.`],
                        npc => [
                            Mood.neutral,
                            `My whole is an object, that magic will make,\nIt brings wrack and ruin to all in its wake...\nNow how long I wonder, will this riddle take?`,
                        ],
                    ],
                ],
            ],
        );
        if (heard && isDared && npc.exists) {
            turnOn(npc, player);
        }
    },
};

export default {
    pluginId: 'rs:before_watchtower',
    hooks: [
        plainTalk('rs:watchtower_wizard', [
            npc => [Mood.neutral, `Who are you? Are you one of the new guards?`],
            player => [Mood.neutral, `No, I'm an adventurer.`],
            npc => [Mood.neutral, `Well what are you doing here?`],
            player => [Mood.neutral, `Looking for adventures - what else?`],
            npc => [Mood.sad, `Oh my, oh my! What does it all matter in the end, anyway?`],
            options => [
                `What's the matter?`,
                [
                    player => [Mood.neutral, `What's the matter?`],
                    npc => [Mood.sad, `Oh dear, oh dear. Darn and drat!`],
                    npc => [Mood.sad, `We try hard to keep this town protected.`],
                    npc => [Mood.sad, `But how can we do that when the Watchtower isn't working?`],
                    player => [Mood.neutral, `What do you mean it isn't working?`],
                    npc => [
                        Mood.neutral,
                        `The Watchtower over here works by the power of magic. An ancient spell designed to ward off ogres that has been in place here for many moons.`,
                    ],
                    npc => [
                        Mood.sad,
                        `The exact knowledge of the spell is lost to us now, but the essence of the spell has been infused into four powering crystals that keep the tower protected from the hordes in the Feldips.`,
                    ],
                    options => [
                        `So how come the spell doesn't work?`,
                        [
                            player => [Mood.neutral, `So how come the spell doesn't work?`],
                            npc => [Mood.sad, `The crystals! The crystals have been taken!`],
                            player => [Mood.quiz, `Taken?`],
                            npc => [Mood.angry, `Stolen!`],
                            player => [Mood.confused, `Stolen?`],
                            npc => [Mood.angry, `Yes, yes! Do I have to repeat myself?`],
                            options => [
                                `I'm not sure I can help.`,
                                [
                                    player => [Mood.neutral, `I'm not sure I can help.`],
                                    npc => [Mood.sad, `Oh dear, what am I to do? The safety of this whole area is in jeopardy!`],
                                ],
                                `I'm not interested.`,
                                [
                                    player => [Mood.neutral, `I'm not interested.`],
                                    npc => [Mood.angry, `That's typical, nowadays. It's left to us wizards to do all the work.`],
                                ],
                            ],
                        ],
                        `I'm not interested in your rantings.`,
                        [player => [Mood.neutral, `I'm not interested in your rantings.`], npc => [Mood.angry, `Hmph! Suit yourself.`]],
                    ],
                ],
                `You wizards are always complaining.`,
                [
                    player => [Mood.happy, `You wizards are always complaining.`],
                    npc => [Mood.angry, `Complaining? Complaining!`],
                    npc => [
                        Mood.neutral,
                        `What folks these days don't realise is that if it weren't for us wizards, this entire world would be overrun with every creature you could possibly imagine. And some you couldn't even conceive of!`,
                    ],
                ],
            ],
        ]),
        plainTalk('rs:ogre_chieftain', [npc => [Mood.angry, `Grrr! Go away from me, vermin!`]]),
        plainTalk('rs:ogre_guard:861', [npc => [Mood.angry, `What do you want, small thing? Leave us alone!`]]),
        plainTalk('rs:enclave_guard', [npc => [Mood.bored, `Stop bothering me, minion!`]]),
        cityGuardsTalk,
        tells('rs:gorad', 'Gorad is busy; try again later.'),
        tells('rs:toban', 'He is busy at the moment.'),
        tells('rs:og', `He's busy; try him another time.`),
        tells('rs:grew', 'The ogre has nothing to say to you at the moment.'),
    ],
} satisfies ContentPlugin;
