import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { type Picture, puzzles } from './scrolls';

/**
 * The puzzle boxes of level 3 (Lost City 377's trail_puzzle.rs2, on the 435's interface 363): twenty-four pieces of a picture in a frame for twenty-five,
 * and a piece beside the hole slides into it. The hint shows the picture as it should be; the client does that by itself.
 */
const SCREEN = 363;
const PIECES = { widgetId: SCREEN, containerId: 1 };
const SOLVED = { widgetId: SCREEN, containerId: 7 };
const SLIDE_SOUND = 'rs:sound/slide_puzzle';
const SIDE = 5;
const PLACES = SIDE * SIDE;
/** The hole, at the end of a picture that is whole. */
const HOLE = null;
/** The first piece of each picture; the rest follow it. */
const FIRST_PIECE: Record<Picture, number> = { castle: 2749, tree: 3619, troll: 3643 };
/** How often the hole is moved about to mix a picture up (Mod Ash, 2 September 2020). */
const MOVES = 101;

const STATE = 'treasureTrailPuzzle';
type Board = (number | null)[];

export const whole = (picture: Picture): Board =>
    Array.from({ length: PLACES }, (_, place) => (place === PLACES - 1 ? HOLE : FIRST_PIECE[picture] + place));

/** The places beside one: a piece slides along its row or its column. */
export const beside = (place: number): number[] => {
    const column = place % SIDE;
    return [
        ...(column > 0 ? [place - 1] : []),
        ...(column < SIDE - 1 ? [place + 1] : []),
        ...(place >= SIDE ? [place - SIDE] : []),
        ...(place < PLACES - SIDE ? [place + SIDE] : []),
    ];
};

/** A picture mixed up by the moves a player could take back, so that it can always be made whole. */
export const mixed = (picture: Picture, roll: () => number): Board => {
    const board = whole(picture);
    let hole = PLACES - 1;
    for (let move = 0; move < MOVES; move++) {
        const next = beside(hole)[Math.floor(roll() * beside(hole).length)];
        board[hole] = board[next];
        board[next] = HOLE;
        hole = next;
    }
    return board;
};

/** The board after the piece at a place slides into the hole beside it; the same board where the hole is not. */
export const slid = (board: Board, place: number): Board => {
    const hole = beside(place).find(other => board[other] === HOLE);
    if (hole === undefined) {
        return board;
    }
    const next = [...board];
    next[hole] = board[place];
    next[place] = HOLE;
    return next;
};

const boardOf = (player: Player): Board | undefined => player.savedMetadata[STATE];

/** A new box begins mixed up as it is first opened. */
export const forgetPuzzle = (player: Player): void => void delete player.savedMetadata[STATE];

export const isWhole = (player: Player, picture: Picture): boolean =>
    boardOf(player)?.every((piece, place) => piece === whole(picture)[place]) === true;

const open: itemInteractionActionHandler = ({ player, itemId }) => {
    const picture = puzzles.get(itemId)!;
    const board = boardOf(player) ?? mixed(picture, random);
    player.savedMetadata[STATE] = board;
    player.interfaceState.openWidget(SCREEN, { slot: 'screen', multi: false });
    player.outgoingPackets.sendUpdateAllWidgetItemsById(SOLVED, whole(picture));
    player.outgoingPackets.sendUpdateAllWidgetItemsById(PIECES, board);
};

const slide: itemInteractionActionHandler = ({ player, itemSlot }) => {
    const board = boardOf(player);
    if (!board || !player.interfaceState.widgetOpen('screen', SCREEN)) {
        return;
    }
    const next = slid(board, itemSlot);
    if (next === board) {
        return;
    }
    player.savedMetadata[STATE] = next;
    player.playSound(SLIDE_SOUND);
    player.outgoingPackets.sendUpdateAllWidgetItemsById(PIECES, next);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:puzzle_boxes',
    hooks: [
        { type: 'item_interaction', itemIds: [...puzzles.keys()], widgets: widgets.inventory, options: 'open', handler: open },
        {
            type: 'item_interaction',
            itemIds: Object.values(FIRST_PIECE).flatMap(first => Array.from({ length: PLACES - 1 }, (_, piece) => first + piece)),
            widgets: PIECES,
            options: 'move',
            handler: slide,
        },
    ],
};

export default plugin;
