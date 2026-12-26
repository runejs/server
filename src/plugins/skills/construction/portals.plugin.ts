import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { askName } from '@engine/world/actor/player/name-input';
import type { Player } from '@engine/world/actor/player/player';
import { ownHomeOf } from './home';
import { houseOf } from './owned-house';
import { enterByPortal, leaveHouse, townOf, towns, visit } from './visits';

/**
 * The portals: a town's into the house, and the one in the garden out of it. The town's options are the manual's (article 2556, 1 November 2006).
 *
 * UNVERIFIED (MF-111): "Never mind", what is said to a player without a house or with one in another town, and what the lock says, are 2009scape's, less
 * its red letters. A film of 2006-07 with the chatbox in it would settle them.
 */
const NO_HOUSE = "You don't have a house, talk to an estate agent to purchase a house.";

/**
 * "You can go to a friend's house by going to their house portal location and clicking 'Go to friend's house'. Enter the person's name, and if they are in
 * their house, you will be allowed in" (Jagex's manual, article 2578), if it is not locked nor in building mode, and their private chat lets them be
 * seen: with it on anyone, on friends those on their list, and off nobody (article 2556, 1 November 2006).
 *
 * UNVERIFIED (MF-137): the refusals are 2009scape's; that of the wrong town is ours, and of private chat its line for a locked house. A film of
 * 2006-07 of each would settle them.
 */
const whyNot = (player: Player, friend: Player | null, portal: number): string | null => {
    const home = friend && ownHomeOf(friend);
    if (friend === player) {
        return "You aren't a friend of yourself!";
    }
    if (!friend) {
        return 'This player is not online.';
    }
    if (!home) {
        return 'This player is not at home right now.';
    }
    if (townOf(home.house).portal !== portal) {
        return `Their house is in ${townOf(home.house).name}.`;
    }
    if (home.building) {
        return 'This player is in building mode.';
    }
    if (home.house.locked || !activeWorld.social.shows(friend.social, player.social)) {
        return 'The other player has locked their house.';
    }
    return null;
};

const goToFriend = async (player: Player, portal: number): Promise<void> => {
    const name = await askName(player);
    if (!name) {
        return;
    }
    // The client has an underscore for a space
    const friend = activeWorld.findActivePlayerByUsername(name) ?? activeWorld.findActivePlayerByUsername(name.replace(/_/g, ' '));
    const why = whyNot(player, friend, portal);
    if (why) {
        player.sendMessage(why);
        return;
    }
    const home = ownHomeOf(friend!)!;
    await visit(player, home, () => ownHomeOf(friend!) === home && whyNot(player, friend, portal) === null);
};

const enter: objectInteractionActionHandler = async ({ player, object }) => {
    let building: boolean | null = null;
    let toFriend = false;
    await dialogue(
        [player],
        [
            options => [
                'Go to your house',
                [execute(() => (building = false))],
                'Go to your house (building mode)',
                [execute(() => (building = true))],
                "Go to a friend's house",
                [execute(() => (toFriend = true))],
                'Never mind',
                [],
            ],
        ],
    );
    if (toFriend) {
        return goToFriend(player, object.objectId);
    }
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

const EXIT_PORTAL = 'rs:object/13405';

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
