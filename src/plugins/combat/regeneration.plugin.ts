import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import { hitpointsOf, isDying, maxHitpointsOf, setHitpoints } from './core/combat-state';
import { npcDetailsOf } from './core/npc-details';

/**
 * One hitpoint comes back every minute.
 */
const REGENERATION_TICKS = 100;

/**
 * Heals the actor a point at a time for as long as they are in the world. The wait is a normal script: it
 * pauses behind a modal interface and ends when the actor leaves.
 */
const regenerate = async (actor: Actor): Promise<void> => {
    while (true) {
        try {
            await actor.tickQueue.requestTicks({ ticks: REGENERATION_TICKS });
        } catch {
            return;
        }
        if (isDying(actor)) {
            continue;
        }
        const hitpoints = hitpointsOf(actor);
        if (hitpoints < maxHitpointsOf(actor)) {
            setHitpoints(actor, hitpoints + 1);
        }
    }
};

const onPlayerInit: playerInitActionHandler = ({ player }) => {
    regenerate(player);
};

const onNpcInit: npcInitActionHandler = ({ npc }) => {
    if (npcDetailsOf(npc)?.combat) {
        regenerate(npc);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:hitpoints_regeneration',
    hooks: [
        { type: 'player_init', handler: onPlayerInit },
        { type: 'npc_init', handler: onNpcInit },
    ],
};

export default plugin;
