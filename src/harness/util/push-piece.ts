import type { PlayerChannel } from '../player';

/** The board of a puzzle box: five by five, its pieces 32 across and 5 apart. */
const BOARD = (363 << 16) | 1;
const SIDE = 5;
const PITCH = 37;
const MIDDLE = 16;

/** Clicks the piece at a place of an open puzzle box, as a player does with the mouse. */
export const pushPiece = async (player: PlayerChannel, place: number): Promise<void> => {
    const board = ((await player.interfaces()).widgets.screen ?? []).find(({ id }) => id === BOARD);
    if (!board) {
        throw new Error('No puzzle box is open');
    }
    const x = board.x + (place % SIDE) * PITCH + MIDDLE;
    const y = board.y + Math.floor(place / SIDE) * PITCH + MIDDLE;
    await player.menuPick(x, y, 'Move');
};
