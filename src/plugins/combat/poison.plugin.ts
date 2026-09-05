import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { playerDeathActionHandler } from '@engine/action/pipe/player-death.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { curePoison, poison, resumePoison } from './core/poison';

/**
 * A blow that carries venom and draws blood poisons its target; the strategies decide which blows carry it
 * and how often, this only applies it.
 */
const envenom: combatHitActionHandler = ({ hit, target, poison: severity }) => {
    if (severity && hit.damage > 0) {
        poison(target, severity);
    }
};

/**
 * Death is the cure, and a player's poison comes back with them when they log in.
 */
const onDeath: playerDeathActionHandler = ({ player }) => {
    curePoison(player);
};

const onLogin: playerInitActionHandler = ({ player }) => {
    resumePoison(player);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:poison',
    hooks: [
        { type: 'combat_hit', handler: envenom },
        { type: 'player_death', handler: onDeath },
        { type: 'player_init', handler: onLogin },
    ],
};

export default plugin;
