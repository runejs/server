import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { losesRum } from '@plugins/items/teleports/crossing';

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

const entersCity: objectInteractionActionHandler = ({ player }) => {
    player.teleport(CITY.clone());
    burstsRum(player);
};
const leavesCity: objectInteractionActionHandler = ({ player }) => {
    player.teleport(DUNGEON.clone());
};

/**
 * Karamjan rum bursts in the volcano's heat, and wounds whoever carries it: a point for each bottle. Jagex, 18 September 2007: "Players entering
 * the TzHaar city will no longer receive minor injuries when holding Karamja rum"; the bottles went on bursting, in other words (the RuneScape
 * wiki, 29 July 2007 and 17 May 2008). Old School has it as before that day: the point a bottle and the line, "Karamja" and all, are its wiki's, and that
 * this way in alone does it.
 *
 * UNVERIFIED (MF-199): that the line was so in 2006, and that several bottles are one wound and not one each. A film of it would settle both.
 */
const burstsRum = (player: Player): void => {
    const bottles = losesRum(player);
    if (bottles > 0) {
        player.sendMessage('Your Karamja Rum explodes in the heat!');
        dealDamage(player, { damage: bottles, atOnce: true });
    }
};

export default {
    pluginId: 'rs:tzhaar_city_passage',
    hooks: [
        { type: 'object_interaction', objectIds: INTO_THE_CITY, options: 'enter', walkTo: true, handler: entersCity },
        { type: 'object_interaction', objectIds: OUT_OF_THE_CITY, options: 'enter', walkTo: true, handler: leavesCity },
    ],
} as ContentPlugin;
