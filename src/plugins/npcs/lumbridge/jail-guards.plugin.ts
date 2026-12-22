import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The guards outside the jail east of Draynor. The words are what the OSRS wiki's Transcript:Jail guard (rev 15095892)
 * keeps as their historical dialogue. These three set upon a passer-by, so they talk only to one they have grown used to;
 * the fourth (917), who does not, is Prince Ali Rescue's.
 *
 * UNVERIFIED (MT-20): no source gives their faces, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'guard' }],
        [
            player => [face, `Hi, who are you guarding here?`],
            guard => [face, `Can't say, all very secret. You should get out of here. I am not supposed to talk while I guard.`],
            options => [
                `Hey, chill out, I won't cause you trouble.`,
                [
                    player => [face, `Hey, chill out, I won't cause you trouble. I was just wondering what you do to relax.`],
                    guard => [face, `You never relax with these people, but it's a good career for a young man.`],
                ],
                `I had better leave, I don't want trouble.`,
                [
                    player => [face, `I had better leave, I don't want trouble.`],
                    guard => [
                        face,
                        `Thanks, I appreciate that. Talking on duty can be punishable by having your mouth stitched up. These are tough people, no mistake.`,
                    ],
                ],
            ],
        ],
    );
};

export default {
    pluginId: 'rs:jail_guards',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: ['rs:jail_guard', 'rs:jail_guard:448', 'rs:jail_guard:449'],
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
