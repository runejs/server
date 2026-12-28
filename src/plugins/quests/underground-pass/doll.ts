import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { gameId } from '@engine/config/item-keys';
import { takeOne } from '@plugins/items/take-one';
import { waitsThere } from '@plugins/quests/waits-there';
import { type ELEMENTS, Item, isOnDoll, putsOnDoll } from './stages';

/** The witch's doll of Iban, and what is rubbed into it: quest_upass.rs2, the liquid by both films and RuneScape's transcript. */

const SEARCHED: [(typeof ELEMENTS)[number], string][] = [
    ['blood', 'Blood has been smeared onto the doll.'],
    ['dove', 'Crushed bones have been spread onto the doll.'],
    ['ashes', 'Burnt ash has been smeared onto the doll.'],
    ['shadow', 'A dark liquid has been poured over the doll.'],
];
export const searchesDoll: itemInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You carefully search the doll...');
    let waits = 1;
    for (const [element, line] of SEARCHED) {
        if (!(await waitsThere(player, waits))) {
            return;
        }
        waits = 0;
        if (isOnDoll(player, element)) {
            player.sendMessage(line);
        }
    }
    if (await waitsThere(player, 0)) {
        player.sendMessage('The doll is made from old wood and cloth.');
    }
};

interface Rubbing {
    element: (typeof ELEMENTS)[number];
    /** Before the first line, and from there until it is on the doll. */
    waits: [number, number?];
    lines: [string, string?];
}
const THINGS: Record<string, Rubbing> = {
    [Item.dove]: {
        element: 'dove',
        waits: [1, 1],
        lines: ["You crumble the dove's skeleton into dust...", '...and rub it into the doll.'],
    },
    [Item.shadow]: {
        element: 'shadow',
        waits: [1, 1],
        lines: ['You pour the strange liquid over the doll...', '...It seeps into the cloth.'],
    },
    // Eight ticks, and one line at the end of them: a film (Lost City)
    [Item.ashes]: { element: 'ashes', waits: [7], lines: ['You rub the ashes into the doll.'] },
};
export const DOLLS_THINGS = Object.keys(THINGS);

export const rubsIntoDoll: itemOnItemActionHandler = async ({ player, usedItem, usedWithItem }) => {
    const [thing, { element, waits, lines }] = Object.entries(THINGS).find(([key]) =>
        [usedItem.itemId, usedWithItem.itemId].includes(gameId(key)),
    )!;
    for (const [n, line] of lines.entries()) {
        if (!(await waitsThere(player, waits[n]!))) {
            return;
        }
        if (n === lines.length - 1) {
            if (!takeOne(player, thing)) {
                return;
            }
            putsOnDoll(player, element);
        }
        player.sendMessage(line!);
    }
};
