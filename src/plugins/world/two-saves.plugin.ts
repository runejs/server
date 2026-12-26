import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { settleExchange } from './two-saves';

const comes: playerInitActionHandler = ({ player }) => settleExchange(player);

export default {
    pluginId: 'rs:two_saves',
    // Before any other: what a player has may be about to change back
    hooks: [{ type: 'player_init', priority: 1000, handler: comes }],
} satisfies ContentPlugin;
