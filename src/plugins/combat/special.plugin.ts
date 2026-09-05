import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { regenerateSpecialEnergy, setSpecialEnergy, specialEnergyOf } from './core/specials';

/**
 * Special attack energy: sent at login and regenerated from then on. The bar itself is the combat tab's, shown
 * and hidden with the weapon by the attack-styles plugin, and the button is that tab's too.
 */
const onLogin: playerInitActionHandler = ({ player }) => {
    setSpecialEnergy(player, specialEnergyOf(player));
    regenerateSpecialEnergy(player);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:special_attack_energy',
    hooks: [{ type: 'player_init', handler: onLogin }],
};

export default plugin;
