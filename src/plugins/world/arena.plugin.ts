import type { playerDeathActionHandler } from '@engine/action/pipe/player-death.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';

/**
 * A player dying in an arena: marked before the respawn moves them, so the arena closes as a death rather than as
 * any other teleport. Runs ahead of the respawn's own death hook.
 */
const dying: playerDeathActionHandler = ({ player }) => {
    player.arena?.markDying();
};

const plugin: ContentPlugin = {
    pluginId: 'rs:arenas',
    hooks: [{ type: 'player_death', priority: 100, handler: dying }],
};

export default plugin;
