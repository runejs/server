import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { keypadButton, settingsButton, tellOfPinAtLogin } from './bank-pin-screens';

/** The bank PIN: its keypad and its settings (bank-pin-screens.ts), by its rules (bank-pin.ts). */
export default {
    pluginId: 'rs:bank_pin',
    hooks: [
        {
            type: 'button',
            widgetId: widgets.bank.pinKeypadWidget.widgetId,
            handler: ({ player, buttonId }) => keypadButton(player, buttonId),
        },
        {
            type: 'button',
            widgetId: widgets.bank.pinSettingsWidget.widgetId,
            handler: ({ player, buttonId }) => settingsButton(player, buttonId),
        },
        { type: 'player_init', handler: ({ player }) => tellOfPinAtLogin(player) },
    ],
} satisfies ContentPlugin;
