import { execute } from '@engine/world/actor/dialogue';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Yanille's Colonel Radick, Sigbert the Adventurer above its dungeon, and Wizard Frumscone below the Wizards' Guild. The words are
 * the OSRS wiki's Transcript:Colonel Radick (rev 15100080), Sigbert the Adventurer (14306123) and Wizard Frumscone (15021885); the
 * moods are Lost City 377's.
 */
/** Those who have just called themselves foes. */
const foes = new WeakSet<object>();

export default {
    pluginId: 'rs:yanille_folk',
    hooks: [
        plainTalk(
            'rs:colonel_radick',
            player => [
                npc => [Mood.confused, `Who goes there? Friend or foe?`],
                options => [
                    `Friend`,
                    [player => [Mood.happy, `Friend.`], npc => [Mood.happy, `Ok good to hear it.`]],
                    `Foe!`,
                    [
                        player => [Mood.angry, `Foe!`],
                        npc => [Mood.confused, `Oh righty...`],
                        execute(() => {
                            foes.add(player);
                        }),
                    ],
                    `Why is this town so heavily defended?`,
                    [
                        player => [Mood.neutral, `Why is this town so heavily defended?`],
                        npc => [
                            Mood.neutral,
                            `Yanille is on the southwest border of Kandarin, Beyond here you go into the Feldip hills which is major Ogre territory. Our job is to defend Yanille from the ogres.`,
                        ],
                    ],
                ],
            ],
            ({ player, npc }) => {
                if (foes.delete(player)) {
                    turnOn(npc, player);
                }
            },
        ),
        plainTalk('rs:sigbert_the_adventurer', [
            npc => [Mood.neutral, `I'd be very careful going down there friend.`],
            options => [
                `Why what's down there?`,
                [
                    player => [Mood.neutral, `Why what's down there ?`],
                    npc => [
                        Mood.happy,
                        `Salarin the twisted. One of Kandarin's most dangerous chaos druids. I tried to take him on, then suddenly felt immensely weak.`,
                    ],
                    npc => [
                        Mood.happy,
                        `I hear he's susceptible to attacks from the mind. However I have no idea what that means, so it's not much help to me.`,
                    ],
                ],
                `Fear not, I am very strong`,
                [
                    player => [Mood.happy, `Fear not, I am very strong`],
                    npc => [Mood.neutral, `You might find you are not so strong shortly...`],
                ],
            ],
        ]),
        plainTalk('rs:wizard_frumscone', [
            npc => [Mood.neutral, `Do you like my magic Zombies? Feel free to kill them, there's plenty more where these came from!`],
        ]),
    ],
};
