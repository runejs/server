import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Yanille's Colonel Radick, Sigbert the Adventurer above its dungeon, and Wizard Frumscone below the Wizards' Guild. The words are
 * the OSRS wiki's Transcript:Colonel Radick (rev 15100080), Sigbert the Adventurer (14306123) and Wizard Frumscone (15021885); the
 * moods are Lost City 377's.
 */
/** The gates of the cage his zombies stand in, under the guild, and how near he must be to see somebody at them. */
const ZOMBIES_CAGE = ['rs:object/2154', 'rs:object/2155'];
const SEES_WITHIN = 12;

/** The cage never opens (Lost City 377, magic_guild.rs2; the same words in the OSRS wiki's transcript of him). */
const guardZombies = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const npc = activeWorld
        .findNpcsByKey('rs:wizard_frumscone', player.instance.instanceId)
        .find(({ exists, position }) => exists && position.withinInteractionDistance(player.position, SEES_WITHIN));
    if (!npc) {
        return;
    }
    await dialogue(
        [player, { npc, key: 'frumscone' }],
        [
            frumscone => [
                Mood.neutral,
                `You can't attack the Zombies in the room, my Zombies are for magic target practice only and should be attacked from the other side of the fence.`,
            ],
        ],
    );
};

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
        { type: 'object_interaction', objectIds: ZOMBIES_CAGE, options: 'open', walkTo: true, handler: guardZombies },
    ],
};
