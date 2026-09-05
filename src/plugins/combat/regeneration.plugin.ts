import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { npcDetailsOf } from './core/npc-details';
import { startRegeneration } from './core/regeneration';

/**
 * Starts the regeneration timers: hitpoints for everyone that can fight, drained and boosted stats for players.
 */
const onPlayerInit: playerInitActionHandler = ({ player }) => {
    startRegeneration(player);
};

const onNpcInit: npcInitActionHandler = ({ npc }) => {
    if (npcDetailsOf(npc)?.combat) {
        startRegeneration(npc);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:regeneration',
    hooks: [
        { type: 'player_init', handler: onPlayerInit },
        { type: 'npc_init', handler: onNpcInit },
    ],
};

export default plugin;
