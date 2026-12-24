import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { ownHomeOf } from './home';
import { houseOf } from './owned-house';
import { enterByPortal, leaveHouse, townOf, towns } from './visits';

/**
 * The portals: a town's into the house, and the one in the garden out of it. The town's options are the manual's (article 2556, 1 November 2006); "Go to
 * a friend's house" comes with the guests.
 *
 * UNVERIFIED (MF-111): "Never mind", what is said to a player without a house or with one in another town, and what the lock says, are 2009scape's, less
 * its red letters. A film of 2006-07 with the chatbox in it would settle them.
 */
const NO_HOUSE = "You don't have a house, talk to an estate agent to purchase a house.";

const enter: objectInteractionActionHandler = async ({ player, object }) => {
    let building: boolean | null = null;
    await dialogue(
        [player],
        [
            options => [
                'Go to your house',
                [execute(() => (building = false))],
                'Go to your house (building mode)',
                [execute(() => (building = true))],
                'Never mind',
                [],
            ],
        ],
    );
    if (building === null) {
        return;
    }
    const house = houseOf(player);
    if (!house) {
        player.sendMessage(NO_HOUSE);
        return;
    }
    const town = townOf(house);
    if (town.portal !== object.objectId) {
        player.sendMessage(`Your house is in ${town.name}.`);
        player.sendMessage('Speak with an estate agent to change your house location.');
        return;
    }
    await enterByPortal(player, building);
};

const leave: objectInteractionActionHandler = ({ player }) => leaveHouse(player);

const lock: objectInteractionActionHandler = ({ player }) => {
    const home = ownHomeOf(player);
    if (!home) {
        player.sendMessage('This is not your house.');
        return;
    }
    home.house.locked = !home.house.locked;
    player.sendMessage(`Your house is now ${home.house.locked ? 'locked' : 'unlocked'}.`);
};

const EXIT_PORTAL = 13405;

export default {
    pluginId: 'rs:house_portals',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: Object.values(towns).map(({ portal }) => portal),
            options: 'enter',
            walkTo: true,
            handler: enter,
        },
        { type: 'object_interaction', objectIds: EXIT_PORTAL, options: 'enter', walkTo: true, handler: leave },
        { type: 'object_interaction', objectIds: EXIT_PORTAL, options: 'lock', walkTo: true, handler: lock },
    ],
} satisfies ContentPlugin;
