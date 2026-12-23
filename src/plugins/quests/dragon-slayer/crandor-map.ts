import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { takeItems } from '@plugins/travel/fare';
import { CRANDOR_MAP, MELZARS_MAP_PART, MINE_MAP_PART, WORMBRAINS_MAP_PART, carried, carries, giveOrDrop } from './stages';

/**
 * The three pieces of the map to Crandor and the map they make: Lost City 377's crandor_map.rs2. Each piece says where
 * it came from; any one used on another joins all three, if all three are carried.
 */

const MAP_PIECES = [MELZARS_MAP_PART, WORMBRAINS_MAP_PART, MINE_MAP_PART];

/** What studying each says. */
export const STUDY: Record<string, string> = {
    [WORMBRAINS_MAP_PART]:
        'This is a piece of map that you got from the Wormbrain, the goblin thief. You will need to join it to the other two map pieces before you can see the route to Crandor.',
    [MELZARS_MAP_PART]:
        "This is a piece of map that you found in Melzar's Maze. You will need to join it to the other two map pieces before you can see the route to Crandor.",
    [MINE_MAP_PART]:
        'This is a piece of map that you found in the chest in the Dwarven Mine. You will need to join it to the other two map pieces before you can see the route to Crandor.',
    // UNVERIFIED (CQ-50): Lost City's "complete guess". A film of the whole map read would settle it.
    [CRANDOR_MAP]: 'This is a map that shows the route through the reefs to Crandor. You will need a ship to follow this route.',
};

const studyOf = (itemId: number): string | undefined => Object.entries(STUDY).find(([key]) => gameId(key) === itemId)?.[1];

export const studyMap: itemInteractionActionHandler = ({ player, itemId }) => {
    const line = studyOf(itemId);
    if (line) {
        dialogue([player], [text => line]);
    }
};

/** Whether the player carries all three pieces. */
export const holdsEveryPiece = (player: Player): boolean => MAP_PIECES.every(piece => carries(player, piece));

/** Joins the pieces: every piece carried goes (there may be more than one of each), and the map comes. */
export const joinPieces: itemOnItemActionHandler = ({ player }) => {
    if (!holdsEveryPiece(player)) {
        player.sendMessage('You still need one more piece of map.');
        return;
    }
    for (const piece of MAP_PIECES) {
        takeItems(player, gameId(piece), carried(player, piece));
    }
    giveOrDrop(player, CRANDOR_MAP);
    dialogue(
        [player],
        [text => 'You join the three pieces together and assemble a map that shows the route through the reefs to Crandor.'],
    );
};
