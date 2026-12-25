import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { homeOf } from './home';
import { PRIZE_KEY, chestSays, roomFor } from './prizes';
import { piecesOf } from './rooms';

/**
 * The games room's prize chest: anybody puts coins in, and a winner's key or the owner, in building mode, takes them all out (Jagex's manual, article 2565).
 *
 * UNVERIFIED (MF-155): what is said when coins go in or come out, when no more fit, and when the chest is empty. What it says to one without a key is
 * recorded (prizes.ts). A recording or a film of 2006-07 of a chest being filled would settle them.
 */
const CHESTS = piecesOf('games_room', 'storage').flatMap(({ objects }) => objects);
const COINS = 'rs:coins';

const open: objectInteractionActionHandler = async ({ player }) => {
    const home = homeOf(player);
    if (!home) {
        return;
    }
    const { house } = home;
    const prize = house.prize ?? 0;
    const theirs = home.owner === player && home.building;
    if (!theirs && !player.inventory.has(PRIZE_KEY)) {
        await dialogue([player], [text => chestSays(home)]);
        return;
    }
    if (prize === 0) {
        player.sendMessage('The chest is empty.');
        return;
    }
    if (!player.giveItem({ itemId: gameId(COINS), amount: prize })) {
        player.sendMessage("You don't have enough inventory space.");
        return;
    }
    if (!theirs) {
        player.removeFirstItem(PRIZE_KEY);
    }
    delete house.prize;
    player.sendMessage(`You take ${prize} coins from the chest.`);
};

const putIn: itemOnObjectActionHandler = ({ player }) => {
    const home = homeOf(player);
    if (!home) {
        return;
    }
    const amount = Math.min(coinsHeld(player), roomFor(home.house));
    if (amount === 0) {
        player.sendMessage('The chest cannot hold any more coins.');
        return;
    }
    payCoins(player, amount);
    home.house.prize = (home.house.prize ?? 0) + amount;
    player.sendMessage(`You put ${amount} coins into the prize chest.`);
};

export default {
    pluginId: 'rs:house_prize_chest',
    hooks: [
        { type: 'object_interaction', objectIds: CHESTS, options: 'open', walkTo: true, handler: open },
        { type: 'item_on_object', objectIds: CHESTS, itemIds: COINS, walkTo: true, handler: putIn },
    ],
} satisfies ContentPlugin;
