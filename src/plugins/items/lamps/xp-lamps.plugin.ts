import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { findItem, findQuest } from '@engine/config/config-handler';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { openSkillChoice } from '@plugins/skills/skill-choice';
import { logger } from '@runejs/common';
import { type XpLamp, lampExperience, lampGrantedLines, lampRefusal, loadXpLamps, questDone } from './xp-lamps';

/**
 * Rubbing an experience lamp: the skill choice opens, refusing what the lamp may not advance; confirmed, the lamp is
 * used up and the skill gets its experience, with the lamp's sound and words. The lamp must still be in the pack at
 * confirm (it may have been dropped meanwhile), or nothing is given.
 */
const lamps = loadXpLamps();

const levelOf = (player: Player, skill: SkillName): number => player.skills[skill].levelForExp;

const grant = (player: Player, key: string, lamp: XpLamp, skill: SkillName): void => {
    if (player.removeFirstItem(findItem(key)!.gameId) === -1) {
        return;
    }
    const experience = lampExperience(lamp, levelOf(player, skill));
    player.skills.addExp(skill, experience);
    if (lamp.sound !== undefined) {
        player.playSound(lamp.sound);
    }
    const lines = lampGrantedLines(lamp, skill, experience).join('\n');
    dialogue([player], [text => lines]).catch(error => logger.error(`Lamp ${key}: ${error}`));
};

const rubbed =
    (key: string, lamp: XpLamp): itemInteractionActionHandler =>
    ({ player }) =>
        openSkillChoice(player, skill => grant(player, key, lamp, skill), {
            refuse: skill =>
                lampRefusal(
                    lamp,
                    skill,
                    levelOf(player, skill),
                    quest => findQuest(quest) !== null,
                    quest => questDone(player, quest),
                ),
        });

export default {
    pluginId: 'rs:xp_lamps',
    hooks: Object.entries(lamps).map(([key, lamp]) => ({
        type: 'item_interaction',
        itemIds: findItem(key)!.gameId,
        options: 'rub',
        handler: rubbed(key, lamp),
    })),
};
