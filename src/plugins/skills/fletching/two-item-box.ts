import { wrapText } from '@engine/util/strings';
import type { Player } from '@engine/world/actor/player/player';

/** The 435's boxes with two items beside the text, for one to four lines: the lines' children from the top, and the second item's. */
const BOXES = [
    { widget: 101, lines: [1], second: 3 },
    { widget: 102, lines: [2, 1], second: 4 },
    { widget: 103, lines: [2, 1, 4], second: 5 },
    { widget: 104, lines: [2, 1, 4, 5], second: 6 },
];
const FIRST_ITEM = 0;
/** The lines' width and font in the cache, all four boxes the same. */
const LINE_WIDTH = 350;
const FONT = 497;
/** Lost City's scale for these boxes, in percent. */
const ZOOM = 200;

/** Lost City's ~doubleobjbox: a line said beside two items, waiting for the player to go on. */
export const twoItemBox = (player: Player, [first, second]: [number, number], text: string): void => {
    const lines = wrapText(text, LINE_WIDTH, FONT);
    const box = BOXES[lines.length - 1];
    const { outgoingPackets } = player;
    outgoingPackets.setItemOnWidget(box.widget, FIRST_ITEM, first, ZOOM);
    outgoingPackets.setItemOnWidget(box.widget, box.second, second, ZOOM);
    lines.forEach((line, index) => outgoingPackets.updateWidgetString(box.widget, box.lines[index], line));
    player.interfaceState.openWidget(box.widget, { slot: 'chatbox' });
};
