import type { PluginHook } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import type { Appearance } from '@engine/world/actor/player/player-data';

/**
 * The 435's makeover screens: rows of pictures and colours, and a button to confirm. A pick is lit by the client from a
 * varp, at the value the picture compares it with, and the server keeps the picks until the player confirms.
 */
export interface PickerScreen {
    widget: number;
    confirm: number;
    /** Each thing to pick: the varp that lights it, and its buttons, by child id, with the value each stands for. */
    choices: { varp: number; buttons: ReadonlyMap<number, number> }[];
}

/** What an open screen has picked, by choice; 0 is nothing yet. */
type Picked = {
    screen: PickerScreen;
    values: number[];
    confirmed: (values: number[]) => void | Promise<void>;
    /** Why a pick is not to be had, by choice and value, or null: one refused is said, and leaves what was picked. */
    refuse?: (choice: number, value: number) => string | null;
};

const open = new WeakMap<Player, Picked>();

/** `count` buttons in a row from child `first`, worth 1, 2, 3… as the screens number them. */
export const inARow = (first: number, count: number): [number, number][] => Array.from({ length: count }, (_, k) => [first + k, k + 1]);

/** Opens a screen with these values picked; `confirmed` is called each time the player confirms, and is to close it once satisfied. */
export const openPicker = (
    player: Player,
    screen: PickerScreen,
    values: number[],
    confirmed: Picked['confirmed'],
    refuse?: Picked['refuse'],
): void => {
    open.set(player, { screen, values: [...values], confirmed, refuse });
    screen.choices.forEach(({ varp }, k) => player.outgoingPackets.updateClientConfig(varp, values[k]));
    player.interfaceState.openWidget(screen.widget, { slot: 'screen' });
};

const press = async (player: Player, screen: PickerScreen, button: number): Promise<void> => {
    const picked = open.get(player);
    if (picked?.screen !== screen || !player.interfaceState.findWidget(screen.widget)) {
        return;
    }
    if (button === screen.confirm) {
        await picked.confirmed([...picked.values]);
        return;
    }
    screen.choices.forEach(({ varp, buttons }, k) => {
        const value = buttons.get(button);
        const refusal = value === undefined ? null : (picked.refuse?.(k, value) ?? null);
        if (refusal) {
            player.sendMessage(refusal);
        } else if (value !== undefined) {
            picked.values[k] = value;
            player.outgoingPackets.updateClientConfig(varp, value);
        }
    });
};

/** The hooks for a screen's buttons. The 435 sends a click as a button or as an option on it, by the button's kind. */
export const pickerHooks = (screen: PickerScreen): PluginHook[] => {
    const buttons = [screen.confirm, ...screen.choices.flatMap(choice => [...choice.buttons.keys()])];
    return [
        {
            type: 'button',
            widgetId: screen.widget,
            buttonIds: buttons,
            handler: ({ player, buttonId }) => press(player, screen, buttonId),
        },
        {
            type: 'widget_interaction',
            widgetIds: screen.widget,
            childIds: buttons,
            handler: ({ player, childId }) => press(player, screen, childId),
        },
    ];
};

/** The screen shut, and the player looking as they picked. */
export const dress = (player: Player, look: Partial<Appearance>): void => {
    player.interfaceState.closeAllSlots();
    player.appearance = { ...player.appearance, ...look };
    player.updateFlags.appearanceUpdateRequired = true;
};
