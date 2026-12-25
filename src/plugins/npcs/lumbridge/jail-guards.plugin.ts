import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { IN_COMBAT_TICKS } from '@plugins/combat/core/combat-state';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The guards outside the jail east of Draynor. The words are what the OSRS wiki's Transcript:Jail guard (rev 15095892)
 * keeps as their historical dialogue. All four set upon a passer-by whom "they think they can kill" (Jagex's manual, 2594, 2 November 2006), one
 * of no more than twice their level, and talk to them only once they have grown used to them; to a stronger one at once. The talk of the fourth
 * (917) is Prince Ali Rescue's.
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

/** When each guard was last struck. */
const struckAt = new WeakMap<Npc, number>();

/**
 * "You will suffer for this!", over a guard's head as the blow that starts his fight lands, and never again in it:
 * AYgahiNzRkw (18 February 2007) 3:18 and 4:29, aCLYSayRErw (29 November 2007) 4:58, and ySB0cdJs83U (19 April 2008) 4:21,
 * where the fight goes on for half a minute after.
 *
 * UNVERIFIED (CW-108): the films show a blow that hurt each time, and no guard who had struck first; here any blow that finds
 * him out of a fight has him say it. A film of a miss, or of a guard who struck first, would settle it.
 */
const shout: combatHitActionHandler = ({ source, target }) => {
    if (!source) {
        return;
    }
    const guard = target as Npc;
    const now = guard.tickQueue.currentTick;
    const last = struckAt.get(guard) ?? Number.NEGATIVE_INFINITY;
    struckAt.set(guard, now);
    if (now - last >= IN_COMBAT_TICKS) {
        guard.say('You will suffer for this!');
    }
};

export default {
    pluginId: 'rs:jail_guards',
    hooks: [
        {
            type: 'combat_hit',
            targets: 'npc',
            npcs: ['rs:jail_guard', 'rs:jail_guard:448', 'rs:jail_guard:449', 'rs:jail_guard:917'],
            handler: shout,
        },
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
