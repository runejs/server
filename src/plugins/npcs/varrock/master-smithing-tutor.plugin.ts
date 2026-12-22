import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Sani, the Master Smithing Tutor of Varrock (Jagex's update of 27 September 2006). Jagex's "The Lumbridge Tutors", saved
 * 21 October 2006: "He's not too talkative, but his advice has been invaluable to many", and no gift of his.
 *
 * UNVERIFIED (TU-7): the one piece of advice older than OSRS's rewrite of 30 April 2020, whose long talk and hammer are
 * not here; the OSRS wiki had it in 2019, for "a high Smithing level". What he said below that level is in no source, so
 * there he gives the game's own answer for one with nothing to say. The level is where his apprentice in Lumbridge
 * begins to send players on to him to learn to smith.
 */
const HIGH_LEVEL = 29;

const talk = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (player.skills.getLevelForExp(player.skills.get('smithing').exp) < HIGH_LEVEL) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    await dialogue(
        [player, { npc, key: 'tutor' }],
        [
            player => [Mood.neutral, `Any advice for an advanced smith?`],
            tutor => [
                Mood.neutral,
                `As you get better you'll find you will be able to smith Mithril and eventually Adamantite and even Runite. This can be very lucrative but very expensive on the coal front. It may be worth you stockpiling coal for a while before attempting these difficult metals or even sticking to good old reliable iron by the bucket load.`,
            ],
        ],
    );
};

export default {
    pluginId: 'rs:master_smithing_tutor',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:master_smithing_tutor',
            options: 'talk-to',
            walkTo: true,
            // A quest that speaks through him answers alone
            priority: -20,
            mayPass: true,
            handler: talk,
        },
    ],
} satisfies ContentPlugin;
