import type { playerDeathActionHandler } from '@engine/action/pipe/player-death.action';
import { jingleEvents } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { FULL_RUN_ENERGY } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { isPlayer } from '@engine/world/actor/util';
import { revive } from './core/death';
import { dropOnDeath } from './core/death-drops';
import { defeatMessage } from './core/pvp';
import { clearSkull, isSkulled } from './core/skull';

/**
 * The respawn: the player comes back where the death's rules say (Lumbridge unless content changed it) with every
 * stat at its level, full hitpoints and run energy, keeping the three priciest units of what they had (four under Protect Item,
 * none under a skull); the rest lies where they died, with bones, and a player who killed them sees it first. The
 * rules may keep everything (`dropItems: false`) or take the lost items for content (`onLost`).
 */
const respawn: playerDeathActionHandler = ({ player, killer, rules }) => {
    // With the comma since about June 2006: on film from 17 June (xxizkIGyjRY) to 30 October 2006 (immv11gGxyo); without it until 16 June
    player.sendMessage(rules.says ?? 'Oh dear, you are dead!');
    const jingle = jingleEvents.death();
    if (jingle) {
        player.music.jingle(jingle);
    }
    const winner = killer && isPlayer(killer) ? killer : undefined;
    winner?.sendMessage(defeatMessage(player));
    if (rules.dropItems) {
        dropOnDeath(player, player.position.copy(), {
            skulled: isSkulled(player),
            owner: winner,
            onLost: rules.onLost,
            instance: rules.dropIn,
        });
    }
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

    // UNVERIFIED (CB-44): the run energy, which is Lost City 377's (player/scripts/death.rs2, healenergy(10000)). A recording with that
    // packet read round a death would settle it.
    player.setRunEnergy(FULL_RUN_ENERGY);
    revive(player);
    player.teleport(rules.respawnAt);
    // The death animation has no end of its own: the client keeps the pose until told otherwise
    player.stopAnimation();
};

const plugin: ContentPlugin = {
    pluginId: 'rs:player_death',
    // Before the prayers go off in the same step: Protect Item has its say while it is still lit
    hooks: [{ type: 'player_death', priority: 10, handler: respawn }],
};

export default plugin;
