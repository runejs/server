import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { findItem } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { type SkillName, expToAddFor } from '@engine/world/actor/skills';
import { openSkillChoice } from '@plugins/skills/skill-choice';
import { serverConfig } from '@server/game/game-server';

/**
 * The level lamp, a test tool: rubbed, it asks which skill, and gives that skill exactly the experience its next level
 * needs, through the game's own experience path, so the level-up message, jingle and dialogue all play. It is never
 * used up. At the highest level it says so and gives nothing.
 */
const LAMP = 'promises:level_lamp';

const advance = (player: Player, skill: SkillName): void => {
    const needed = player.skills.expToNextLevel(skill);
    if (needed <= 0) {
        player.sendMessage(`Your ${skill} level is already 99.`);
        return;
    }
    player.skills.addExp(skill, expToAddFor(needed, serverConfig.expRate));
};

const rub: itemInteractionActionHandler = ({ player }) => openSkillChoice(player, skill => advance(player, skill));

export default {
    pluginId: 'promises:level_lamp',
    hooks: [{ type: 'item_interaction', itemIds: findItem(LAMP)!.gameId, options: 'rub', handler: rub }],
};
