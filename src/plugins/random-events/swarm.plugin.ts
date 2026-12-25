import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { turnOn } from '@plugins/combat/core/turn-on';
import { addRandomEvent, eventOver } from './core/events';
import { bringAttacker, cannotBeFought, untilItLosesThem } from './core/visitors';

/**
 * The swarm: it bites the player it comes to until they run from it, and cannot be fought (tip.it, 31 October 2006; Zybez, 14 August
 * 2006; Jagex's article: "it's best to run away until they leave you alone").
 *
 * A bite every eight ticks, of 0 to 2, and through a fight with something else: on film (tw66JWQzpD0, 22 September 2006;
 * 5NgTccJZh1o, 28 May 2007), where Lost City 377 has seven and the OSRS wiki six. Its levels and how far it goes after a player are
 * Lost City's (macro_event_swarm.rs2, antimacro.npc).
 */
const SWARM = 'rs:swarm';
const APPEARS = 'rs:sound/swarm_appear';
const LEASH = 3;
const LOOKS_UP_EVERY = 20;

cannotBeFought(SWARM);

addRandomEvent({
    key: 'swarm',
    general: true,
    begin: player =>
        bringAttacker(player, SWARM, async visit => {
            const { npc } = visit;
            visit.over = true;
            player.playSound(APPEARS);
            // It is upon them, and there is nothing more to come of it: another event may
            eventOver(player);
            turnOn(npc, player, { leash: LEASH });
            await untilItLosesThem(visit, LOOKS_UP_EVERY);
            npc.despawn();
        }),
});

export default { pluginId: 'rs:random_event_swarm', hooks: [] } satisfies ContentPlugin;
