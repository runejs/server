import type { playerDeathActionHandler } from '@engine/action/pipe/player-death.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { revive } from './core/death';

/**
 * Where a dead player comes back: Lumbridge, by the castle.
 */
const RESPAWN = new Position(3222, 3218, 0);

/**
 * The respawn: the player comes back in Lumbridge with every stat at its level and full hitpoints. Nothing is
 * dropped yet; what is kept and lost on death comes later, once the loop has been stable for a while.
 */
const respawn: playerDeathActionHandler = ({ player }) => {
    player.sendMessage('Oh dear, you are dead!');

    player.skills.values.forEach((value, skillId) => {
        if (!value || skillId === Skill.HITPOINTS) {
            return;
        }
        const level = player.skills.getLevelForExp(value.exp);
        if (value.level !== level) {
            player.skills.setLevel(skillId, level);
            player.outgoingPackets.updateSkill(skillId, level, value.exp);
        }
    });

    revive(player);
    player.teleport(RESPAWN);
    // The death animation has no end of its own: the client keeps the pose until told otherwise
    player.stopAnimation();
};

const plugin: ContentPlugin = {
    pluginId: 'rs:player_death',
    hooks: [{ type: 'player_death', handler: respawn }],
};

export default plugin;
