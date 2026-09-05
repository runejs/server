import type { playerDeathActionHandler } from '@engine/action/pipe/player-death.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { isPlayer } from '@engine/world/actor/util';
import { revive } from './core/death';
import { dropOnDeath } from './core/death-drops';
import { defeatMessage } from './core/pvp';
import { clearSkull, isSkulled } from './core/skull';

/**
 * Where a dead player comes back: Lumbridge, by the castle.
 */
const RESPAWN = new Position(3222, 3218, 0);

/**
 * The respawn: the player comes back in Lumbridge with every stat at its level and full hitpoints, keeping the
 * three priciest units of what they had (four under Protect Item, none under a skull); the rest lies where
 * they died, with bones, and a player who killed them sees it first.
 */
const respawn: playerDeathActionHandler = ({ player, killer }) => {
    player.sendMessage('Oh dear, you are dead!');
    const winner = killer && isPlayer(killer) ? killer : undefined;
    winner?.sendMessage(defeatMessage(player));
    dropOnDeath(player, player.position.copy(), { skulled: isSkulled(player), owner: winner });
    clearSkull(player);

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
