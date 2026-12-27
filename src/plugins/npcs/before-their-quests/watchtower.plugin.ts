import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';
import { tells } from './tells';

/**
 * The wizards of Yanille's Watchtower and the ogres about it, to somebody who has not begun Watch Tower: Lost City 377's scripts of
 * quest_itwatchtower and area_yanille. OSRS has the wizard say more, by its rework of 5 December 2006, which our cache is older than.
 * Whether to be of help is the quest's to ask.
 *
 * Not here: the guards at Gu'Tanoth's gates and wall (858 to 860), who throw out whom they speak to; ours let everybody by until the quest is built.
 */
export default {
    pluginId: 'rs:before_watchtower',
    hooks: [
        plainTalk('rs:watchtower_wizard', [
            npc => [Mood.sad, `Oh my, oh my!`],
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
                        `The Watchtower here works by the power of magic. An ancient spell designed to ward off ogres that has been in place here for many moons.`,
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
        tells('rs:og', `He's busy; try him another time.`),
        tells('rs:grew', 'The ogre has nothing to say to you at the moment.'),
    ],
} satisfies ContentPlugin;
