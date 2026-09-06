import type { commandActionHandler } from '@engine/action/pipe/player-command.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { FULL_SPECIAL_ENERGY, setSpecialEnergy } from '@plugins/combat/core/specials';

/**
 * `::spec` or `::special` refills the special attack bar, for testing specials without the five-minute wait.
 */
const refill: commandActionHandler = ({ player }) => {
    setSpecialEnergy(player, FULL_SPECIAL_ENERGY);
    player.sendMessage('Special attack energy refilled.');
};

const plugin: ContentPlugin = {
    pluginId: 'rs:special_command',
    hooks: [{ type: 'player_command', commands: ['spec', 'special'], handler: refill }],
};

export default plugin;
