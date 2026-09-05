import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { widgets } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { SidebarTab } from '@engine/world/actor/player/player';
import { serverConfig } from '@server/game/game-server';

/**
 * Shows the combat tab for the player's current weapon.
 *
 * Until the combat system's attack styles are built (see COMBAT-PLAN.md, phase 2), every weapon shows the
 * unarmed tab. The previous style plugin was removed with the rest of the combat scaffolding; this is the one
 * entry point its callers keep.
 */
export const showAttackStyleTab = (player: Player): void => {
    player.modifyWidget(widgets.defaultCombatStyle, { childId: 0, text: 'Unarmed' });
    player.setSidebarWidget(SidebarTab.COMBAT, widgets.defaultCombatStyle);
};

const onLogin: playerInitActionHandler = ({ player }) => {
    if (!serverConfig.tutorialEnabled || player.savedMetadata.tutorialComplete) {
        showAttackStyleTab(player);
    }
};

export default {
    pluginId: 'rs:attack_styles',
    hooks: [{ type: 'player_init', handler: onLogin }],
};
