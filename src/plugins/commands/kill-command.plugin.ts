import type { commandActionHandler } from '@engine/action/pipe/player-command.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { isDying, setHitpoints } from '@plugins/combat/core/combat-state';
import { die } from '@plugins/combat/core/death';

/**
 * `::kill` kills the player who typed it; `::kill <name>` kills that player. The death runs exactly as a killing
 * blow would, so the animation, the respawn and everything hooked on player_death can be checked in a moment.
 */
const kill: commandActionHandler = ({ player, args }) => {
    const name = String(args.name ?? '').trim();
    const target = name ? activeWorld.findPlayer(name) : player;
    if (!target) {
        player.sendMessage(`There is no player called ${name} online.`);
        return;
    }
    if (isDying(target)) {
        return;
    }
    setHitpoints(target, 0);
    die(target, target === player ? null : player);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:kill_command',
    hooks: [
        {
            type: 'player_command',
            commands: 'kill',
            args: [{ name: 'name', type: 'string', defaultValue: '' }],
            handler: kill,
        },
    ],
};

export default plugin;
