import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Position } from '@engine/world/position';

/**
 * The way between Karamja Dungeon and the TzHaar's city: the cave entrance by the volcano's rope, and the one in the city that
 * leads back (Lost City 377's passages.rs2 has the tiles). The way out is recorded twice (OSRS 1858 and 1144): the tick after
 * the player's last step they stand in the dungeon, with nothing seen, heard or said.
 *
 * UNVERIFIED (MT-36): the way in is built as the way out is recorded. Lost City has a line for both, "You walk through the
 * passage...", and a tick more. A film of 2006 of either would settle it.
 */
const INTO_THE_CITY = 'rs:object/9358';
const OUT_OF_THE_CITY = 'rs:object/9359';
const CITY = new Position(2480, 5174, 0);
const DUNGEON = new Position(2862, 9572, 0);

const passTo =
    (landing: Position): objectInteractionActionHandler =>
    ({ player }) => {
        player.teleport(landing.clone());
    };

export default {
    pluginId: 'rs:tzhaar_city_passage',
    hooks: [
        { type: 'object_interaction', objectIds: INTO_THE_CITY, options: 'enter', walkTo: true, handler: passTo(CITY) },
        { type: 'object_interaction', objectIds: OUT_OF_THE_CITY, options: 'enter', walkTo: true, handler: passTo(DUNGEON) },
    ],
} as ContentPlugin;
