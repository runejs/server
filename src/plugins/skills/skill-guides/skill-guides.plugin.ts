import type { ButtonActionHook, buttonActionHandler } from '@engine/action/pipe/button.action';
import type { WidgetInteractionActionHook, widgetInteractionActionHandler } from '@engine/action/pipe/widget-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { logger } from '@runejs/common';
import type { SkillGuide, SkillSubGuide } from './skill-guide-config';
import { loadSkillGuideConfigurations } from './skill-guide-config';

const skillGuidePath = __dirname.replace(/dist/, 'src');
const sidebarTextIds = [131, 108, 109, 112, 122, 125, 128, 143, 146, 149, 159, 162, 165];
const sidebarIds = [129, 98, -1, 110, 113, 123, 126, 134, 144, 147, 150, 160, 163];
let guides: SkillGuide[] = [];
/** The rows the interface has: a level (from child 5), a line (from 45) and an icon each. */
export const GUIDE_ROWS = 40;

function loadGuide(player: Player, guideId: number, subGuideId: number = 0, refreshSidebar: boolean = true): void {
    const guide = guides.find(g => g.id === guideId);

    if (!guide) {
        logger.error(`Could not find skill guide with id ${guideId}`);
        return;
    }

    if (refreshSidebar) {
        player.modifyWidget(widgets.skillGuide, { childId: 133, text: guide.members ? 'Members only skill' : '' });

        for (let i = 0; i < sidebarTextIds.length; i++) {
            const sidebarId = sidebarIds[i];
            let hidden: boolean = true;

            if (i >= guide.sub_guides.length) {
                player.modifyWidget(widgets.skillGuide, { childId: sidebarTextIds[i], text: '' });
                hidden = true;
            } else {
                player.modifyWidget(widgets.skillGuide, { childId: sidebarTextIds[i], text: guide.sub_guides[i].name });
                hidden = false;
            }

            if (sidebarId !== -1) {
                // Apparently you can never have only TWO subguides...
                // Because childId 98 deletes both options 2 AND 3. So, good thing there are no guides with only 2 sections, I guess?...
                // Verified this in an interface editor, and they are indeed grouped in a single layer for some reason...
                player.modifyWidget(widgets.skillGuide, { childId: sidebarIds[i], hidden });
            }
        }
    }

    const subGuide: SkillSubGuide = guide.sub_guides[subGuideId];

    player.modifyWidget(widgets.skillGuide, { childId: 1, text: guide.name + ' - ' + subGuide.name });

    // UNVERIFIED (SG-1): three tabs of ours have more lines than there are rows, and show the first 40. A picture of 2006 of
    // Magic's, Hitpoints' or Construction's would show how Jagex fitted them.
    const lines = subGuide.lines.slice(0, GUIDE_ROWS);
    const itemIds = Array.from({ length: GUIDE_ROWS }, (_, row) => lines[row]?.item?.gameId ?? null);
    player.outgoingPackets.sendUpdateAllWidgetItemsById({ widgetId: widgets.skillGuide, containerId: 132 }, itemIds);

    for (let i = 0; i < GUIDE_ROWS; i++) {
        if (lines.length <= i) {
            player.modifyWidget(widgets.skillGuide, { childId: 5 + i, text: '' });
            player.modifyWidget(widgets.skillGuide, { childId: 45 + i, text: '' });
        } else {
            player.modifyWidget(widgets.skillGuide, { childId: 5 + i, text: lines[i].level.toString() });
            player.modifyWidget(widgets.skillGuide, { childId: 45 + i, text: lines[i].text });
        }
    }

    player.interfaceState.openWidget(widgets.skillGuide, {
        slot: 'screen',
        multi: false,
    });
    player.metadata.activeSkillGuide = guideId;
}

/** Opens a skill's guide, by the guide's own number. */
export const openSkillGuide = async (player: Player, guideId: number): Promise<void> => {
    if (!guides.length) {
        guides = await loadSkillGuideConfigurations(skillGuidePath);
    }

    loadGuide(player, guideId);
};

export const guideHandler: buttonActionHandler = ({ player, buttonId }) => openSkillGuide(player, buttonId);

export const subGuideHandler: widgetInteractionActionHandler = async details => {
    const { player, childId } = details;

    if (!guides.length) {
        guides = await loadSkillGuideConfigurations(skillGuidePath);
    }

    const activeSkillGuide = player.metadata.activeSkillGuide;

    if (!activeSkillGuide) {
        return;
    }

    const guide = guides.find(g => g.id === activeSkillGuide);

    if (!guide) {
        logger.error(`Could not find skill guide with id ${activeSkillGuide}`);
        return;
    }

    const subGuideId = sidebarTextIds.indexOf(childId);

    if (subGuideId >= guide.sub_guides.length) {
        return;
    }

    loadGuide(player, guide.id, subGuideId, true);
};

export default {
    pluginId: 'rs:skill_guides',
    hooks: [
        {
            type: 'button',
            widgetId: widgets.skillsTab,
            handler: guideHandler,
        } as ButtonActionHook,
        {
            type: 'widget_interaction',
            widgetIds: widgets.skillGuide,
            optionId: 0,
            handler: subGuideHandler,
        } as WidgetInteractionActionHook,
    ],
};
