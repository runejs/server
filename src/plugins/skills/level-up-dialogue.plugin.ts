import type { widgetInteractionActionHandler } from '@engine/action/pipe/widget-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import type { SkillName } from '@engine/world/actor/skills';
import * as unlocks from '../../../data/config/level-unlocks.json';

const widgetIds = [158, 161, 175, 167, 171, 170, 168, 159, 177, 165, 164, 163, 160, 174, 169, 166, 157, 176, 173, 162, 172];

/** What a skill's level opens, by the level-up box it follows: the skills data/config/level-unlocks.json has. */
const skillByWidget: Record<number, SkillName & keyof typeof unlocks> = { 173: 'slayer' };

interface Unlock {
    item?: string;
    text: string;
}

export const unlockAt = (skill: keyof typeof unlocks, level: number): Unlock | undefined =>
    (unlocks[skill] as unknown as Record<string, Unlock>)[level];

/**
 * Closes a level-up box the player has read, and shows what the level opens in the next one (Lost City 377's levelup:
 * the box, its continue line, then levelup_unlocks for the level the skill has by then).
 */
export const handler: widgetInteractionActionHandler = async ({ player, widgetId }) => {
    player.interfaceState.closeChatOverlayWidget();
    const skill = skillByWidget[widgetId];
    const unlock = skill && unlockAt(skill, player.skills.getLevel(skill, true));
    if (unlock) {
        await dialogue([player], [unlock.item ? item => [unlock.item, unlock.text] : text => unlock.text]);
    }
};

export default {
    pluginId: 'rs:close_level_up_message',
    hooks: [{ type: 'widget_interaction', widgetIds, handler, cancelActions: false }],
};
