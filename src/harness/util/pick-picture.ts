import type { PlayerChannel } from '../player';

/** The furniture menus of seven pieces and of three: their pictures' part, how many stand in a row, and what lies between two of them (the 435 cache). */
const MENUS = {
    396: { pictures: 132, columns: 2, across: 184, down: 33 },
    394: { pictures: 106, columns: 3, across: 124, down: 0 },
} as const;
const PICTURE = 32;

export type PictureMenu = keyof typeof MENUS;

/** Chooses the picture at this place of a furniture menu that is open. The client has no name for one, so it is clicked where it is drawn. */
export const pickPicture = async (player: PlayerChannel, menu: PictureMenu, place: number): Promise<void> => {
    const { pictures, columns, across, down } = MENUS[menu];
    const part = (await player.interfaces()).widgets.screen!.find(({ id }) => id === ((menu << 16) | pictures))!;
    if (!part.items!.some(({ slot }) => slot === place)) {
        throw new Error(`Nothing is offered at place ${place} of ${menu}`);
    }
    const x = part.x + (place % columns) * (PICTURE + across) + PICTURE / 2;
    const y = part.y + Math.floor(place / columns) * (PICTURE + down) + PICTURE / 2;
    await player.menuPick(x, y, 'Build');
};
