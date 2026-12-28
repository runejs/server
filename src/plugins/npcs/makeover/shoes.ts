import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { type PickerScreen, openPicker } from './picker';

/** Yrsa's screen: the six colours of a shoe, whose pictures are items the game keeps for it (Lost City 289's viking_clothing_shopkeeper.rs2). */
const SHOE_COLOURS = 6;
export const SHOES: PickerScreen & { pictures: number } = {
    widget: 200,
    confirm: 89,
    choices: [{ varp: 261, buttons: new Map(Array.from({ length: SHOE_COLOURS }, (_, colour) => [96 + colour, colour + 1])) }],
    pictures: 90,
};
const SHOE_PICTURES = ['rs:shoe', 'rs:shoe:3681', 'rs:shoe:3682', 'rs:shoe:3683', 'rs:shoe:3684', 'rs:shoe:3685'];
const PICTURE_ZOOM = 200;

/** `picked` is a colour of `feetColor`, and one more, or 0 for none yet. */
export const openShoes = (player: Player, picked: number, confirmed: (picked: number) => void | Promise<void>): void => {
    SHOE_PICTURES.forEach((shoe, picture) =>
        player.outgoingPackets.setItemOnWidget(SHOES.widget, SHOES.pictures + picture, gameId(shoe), PICTURE_ZOOM),
    );
    player.modifyWidget(SHOES.widget, { childId: SHOES.confirm, text: 'CONFIRM' });
    openPicker(player, SHOES, [picked], ([colour]) => confirmed(colour));
};
