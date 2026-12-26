import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { isDone } from './stages';

/**
 * Thormac's window, `thormac`: "What would you like to enchant?", with a picture and a name of each staff (thormac.rs2). Our cache has a sixth,
 * mud, which Lost City does not know; the film asks for it (9:42).
 */
export const STAFF_WINDOW = 332;
export const STAVES: Record<number, { name: string; plain: string; mystic: string }> = {
    98: { name: 'Air Battlestaff', plain: 'rs:air_battlestaff', mystic: 'rs:mystic_air_staff' },
    99: { name: 'Water Battlestaff', plain: 'rs:water_battlestaff', mystic: 'rs:mystic_water_staff' },
    100: { name: 'Earth Battlestaff', plain: 'rs:earth_battlestaff', mystic: 'rs:mystic_earth_staff' },
    101: { name: 'Fire Battlestaff', plain: 'rs:fire_battlestaff', mystic: 'rs:mystic_fire_staff' },
    102: { name: 'Lava Battlestaff', plain: 'rs:lava_battlestaff', mystic: 'rs:mystic_lava_staff' },
    103: { name: 'Mud Battlestaff', plain: 'rs:mud_battlestaff', mystic: 'rs:mystic_mud_staff' },
};
const AIR = 98;
const PICTURE_SIZE = 150;
const PRICE = 40_000;

export const showStaves = (player: Player): void => {
    for (const [child, { plain }] of Object.entries(STAVES)) {
        // The window's own picture is the air staff's, which Lost City leaves as it is.
        // UNVERIFIED (CQ-108): that the mud staff's is put in like the other four. A film of the window would settle it
        if (Number(child) !== AIR) {
            player.outgoingPackets.setItemOnWidget(STAFF_WINDOW, Number(child), gameId(plain), PICTURE_SIZE);
        }
    }
    player.interfaceState.openWidget(STAFF_WINDOW, { slot: 'screen', multi: false });
};

export const enchant: buttonActionHandler = ({ player, buttonId }) => {
    const staff = STAVES[buttonId];
    if (!staff || !isDone(player) || !player.interfaceState.findWidget(STAFF_WINDOW)) {
        return;
    }
    const { name } = staff;
    if (!player.inventory.has(staff.plain)) {
        // In capitals, as the window has it, on the film; Lost City writes the name small
        player.sendMessage(`You don't have ${/^[AE]/.test(name) ? 'an' : 'a'} ${name}.`);
        return;
    }
    if (coinsHeld(player) < PRICE) {
        void dialogue([player], [text => 'You need 40,000 coins to pay Thormac.']);
        return;
    }
    payCoins(player, PRICE);
    player.removeFirstItem(staff.plain);
    player.giveItem(staff.mystic);
    player.sendMessage(`Thormac enchants your ${name}.`);
};
