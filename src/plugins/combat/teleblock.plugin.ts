import type { playerDeathActionHandler } from '@engine/action/pipe/player-death.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { endTeleblock, followTeleblocks } from './core/teleblock';

/**
 * Counts down Tele Blocks from the first login on (a saved one picks up where it was), and ends one on death.
 */
const onLogin: playerInitActionHandler = () => {
    followTeleblocks(activeWorld);
};

const onDeath: playerDeathActionHandler = ({ player }) => {
    endTeleblock(player);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:teleblock',
    hooks: [
        { type: 'player_init', handler: onLogin },
        { type: 'player_death', handler: onDeath },
    ],
};

export default plugin;
