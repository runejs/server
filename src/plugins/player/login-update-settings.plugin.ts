import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { widgets } from '@engine/config/config-handler';
import { validateSettings } from '@engine/world/actor/player/player-data';
import { widgetScripts } from '@engine/world/config/widget';

export const handler: playerInitActionHandler = ({ player }) => {
    validateSettings(player);

    const settings = player.settings;
    player.outgoingPackets.updateClientConfig(widgetScripts.brightness, settings.screenBrightness);
    player.outgoingPackets.updateClientConfig(widgetScripts.mouseButtons, settings.twoMouseButtonsEnabled ? 0 : 1);
    player.outgoingPackets.updateClientConfig(widgetScripts.splitPrivateChat, settings.splitPrivateChatEnabled ? 1 : 0);
    player.outgoingPackets.updateClientConfig(widgetScripts.chatEffects, settings.chatEffectsEnabled ? 0 : 1);
    player.outgoingPackets.updateClientConfig(widgetScripts.acceptAid, settings.acceptAidEnabled ? 1 : 0);
    player.outgoingPackets.updateClientConfig(widgetScripts.musicPlayerAutoManual, settings.musicPlayerMode);
    player.outgoingPackets.updateClientConfig(widgetScripts.musicPlayerLoop, settings.musicPlayerLoopMode);
    player.outgoingPackets.updateClientConfig(widgetScripts.musicVolume, settings.musicVolume);
    player.outgoingPackets.updateClientConfig(widgetScripts.soundEffectVolume, settings.soundEffectVolume);
    player.outgoingPackets.updateClientConfig(widgetScripts.areaEffectVolume, settings.areaEffectVolume);
    player.outgoingPackets.updateClientConfig(widgetScripts.runMode, settings.runEnabled ? 1 : 0);
    player.outgoingPackets.updateRunEnergy(Math.floor(player.runEnergy / 100));
    player.outgoingPackets.updateClientConfig(widgetScripts.autoRetaliate, settings.autoRetaliateEnabled ? 0 : 1);
    player.outgoingPackets.updateClientConfig(widgetScripts.attackStyle, settings.attackStyle);
    player.outgoingPackets.updateClientConfig(widgetScripts.bankInsertMode, settings.bankInsertMode);
    player.outgoingPackets.updateClientConfig(widgetScripts.bankWithdrawNoteMode, settings.bankWithdrawNoteMode);
    player.outgoingPackets.updateSocialSettings();
    player.outgoingPackets.setReportAbuseWidget(widgets.reportAbuse);
};

export default {
    pluginId: 'rs:update_player_settings',
    hooks: [{ type: 'player_init', handler }],
};
