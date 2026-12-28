import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { setDropRule } from '@plugins/items/item-rules';
import { type Home, homeOf, ownHomeOf } from './home';
import { houseOf } from './owned-house';
import { expelGuests, guestsOf, leaveBehind, leaveHouse, setBuildingMode } from './visits';

/**
 * House Options, the 435's interface 398, behind the button of the options tab: building mode, out of the house, and how many rooms it has. Its own
 * scripts read the two varps.
 */
const HOUSE_OPTIONS = 398;
const OPEN_BUTTON = 5;
const Button = { off: 1, leave: 13, on: 14, expel: 15, underExpel: 5 };
const BUILDING_VARP = 261;
const ROOMS_VARP = 262;

const open: buttonActionHandler = ({ player }) => {
    player.outgoingPackets.updateClientConfig(BUILDING_VARP, ownHomeOf(player)?.building ? 1 : 0);
    player.outgoingPackets.updateClientConfig(ROOMS_VARP, houseOf(player)?.rooms.length ?? 0);
    player.interfaceState.openWidget(HOUSE_OPTIONS, { slot: 'tabarea' });
};

/**
 * "If you wish to change into Building mode and have items on the ground they will be destroyed. You will be prompted if this happens" (Jagex's manual,
 * article 2578, 2 November 2006).
 *
 * UNVERIFIED (MF-112): the words of the prompt are ours: no source has them. A film of 2006-07 would settle them.
 */
const mayDestroy = async (player: Player): Promise<boolean> => {
    let sure = false;
    await dialogue(
        [player],
        [options => titled('Items on the floor will be destroyed. Go on?', ['Yes', [execute(() => (sure = true))], 'No', []])],
    );
    return sure;
};

const lyingIn = ({ instance }: Home) =>
    [...instance.chunkModifications.values()].flatMap(({ mods }) => [...mods.values()].flatMap(({ worldItems }) => worldItems));

const toggle: buttonActionHandler = async ({ player, buttonId }) => {
    const home = ownHomeOf(player);
    const building = buttonId === Button.on;
    if (!home) {
        // UNVERIFIED (MF-112): 2009scape's words
        player.sendMessage("Building mode really only helps if you're in a house.");
        return;
    }
    if (home.building === building || player.delayManager.isDelayed()) {
        return;
    }
    if (building && lyingIn(home).length) {
        if (!(await mayDestroy(player)) || ownHomeOf(player) !== home || player.delayManager.isDelayed()) {
            return;
        }
        lyingIn(home).forEach(item => home.instance.despawnWorldItem(item));
    }
    await setBuildingMode(player, home, building);
};

const leave: buttonActionHandler = ({ player }) => {
    if (!homeOf(player)) {
        // UNVERIFIED (MF-112): 2009scape's words
        player.sendMessage("You can't do this outside of your house.");
        return;
    }
    leaveHouse(player);
};

const expel: buttonActionHandler = ({ player }) => {
    const home = ownHomeOf(player);
    if (!home) {
        // UNVERIFIED (MF-137): these words are ours: no source has any. A film of 2006-07 of the button would settle them
        player.sendMessage("You can't do this outside of your house.");
        return;
    }
    // As recorded in the tick of the button (OSRS 2858, t5016). UNVERIFIED (MF-137): that it was so in 2006, and what is said of two guests or of none, which
    // nobody has: nothing is said then
    if (guestsOf(home).length === 1) {
        player.sendMessage('Attempted to expel one guest.');
    }
    expelGuests(home);
};

// "You cannot drop items in Building mode" (article 2578).
// UNVERIFIED (MF-112): what is said is ours: no source has it. A film of 2006-07 of one dropped would settle it.
setDropRule('house-in-building-mode', player => {
    const building = !!homeOf(player)?.building;
    if (building) {
        player.sendMessage("You can't drop items in building mode.");
    }
    return building;
});

/** A server that stopped with the player in a house has left its things on them. */
const comesBack: playerInitActionHandler = ({ player }) => leaveBehind(player);

export default {
    pluginId: 'rs:house_options',
    hooks: [
        { type: 'player_init', handler: comesBack },
        { type: 'button', widgetId: widgets.settingsTab, buttonIds: OPEN_BUTTON, handler: open },
        { type: 'button', widgetId: HOUSE_OPTIONS, buttonIds: [Button.on, Button.off], handler: toggle },
        { type: 'button', widgetId: HOUSE_OPTIONS, buttonIds: Button.leave, handler: leave },
        { type: 'button', widgetId: HOUSE_OPTIONS, buttonIds: [Button.expel, Button.underExpel], handler: expel },
    ],
} satisfies ContentPlugin;
