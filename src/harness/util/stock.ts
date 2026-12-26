import type { InventoryItem, PlayerChannel, WidgetView } from '../player';

/** From one thing to the next in a general shop's window (300), and the middle of the picture in its place, in the client's dots. */
const SHOPS_PITCH = { x: 47, y: 47 };
const MIDDLE_OF_PICTURE = 16;

/** Clicks an option of a thing that a window on the screen lies out, by its row in the client's own menu; whether there was one. */
export const clickInStock = async (
    player: PlayerChannel,
    shown: WidgetView,
    item: InventoryItem,
    option: string,
    pitch = SHOPS_PITCH,
): Promise<boolean> => {
    // Its width and height are in places, a picture and the gap after it each
    for (let place = 0; place < shown.width * shown.height; place++) {
        const x = shown.x + (place % shown.width) * pitch.x + MIDDLE_OF_PICTURE;
        const y = shown.y + Math.floor(place / shown.width) * pitch.y + MIDDLE_OF_PICTURE;
        const { menu } = await player.menuAt(x, y);
        const row = menu.find(each => each.option === option && each.target.includes(item.name!));
        if (row) {
            await player.menuPick(x, y, row.option);
            return true;
        }
    }
    return false;
};
