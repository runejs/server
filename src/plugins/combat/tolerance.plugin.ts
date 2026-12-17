import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { followTolerance, noteTolerance } from './core/tolerance';

/**
 * Notes where each player logs in, and follows where every player goes, for the aggressive NPCs' tolerance of them.
 */
const onPlayerInit: playerInitActionHandler = ({ player }) => {
    noteTolerance(player);
    followTolerance(activeWorld);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:aggression_tolerance',
    hooks: [{ type: 'player_init', handler: onPlayerInit }],
};

export default plugin;
