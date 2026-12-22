import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { getItemFromContainer } from '@engine/world/items/item-container';
import { schedule } from '@engine/world/task';
import { freeTileAround } from '@plugins/combat/core/squares';

/**
 * Release and Release All on bloated toads (Lost City 377's bloated_toad.rs2): each toad comes out beside the player, may croak,
 * hops off and is gone ten ticks later.
 */
const BLOATED_TOAD = 'rs:bloated_toad';
const TOAD = 'rs:swamp_toad';
const HOPS_OFF_TICKS = 10;
const CROAKS = ['Croak!', 'Ribbet!', null];
/** One release in this many has the player cheer them on. */
const CHEER_ONE_IN = 5;

const hopOff = async (player: Player): Promise<void> => {
    const from = freeTileAround(player, player.position, 1, 1);
    if (!from) {
        return;
    }
    const toad = await activeWorld.spawnNpc(TOAD, from, 'SOUTH', 0, player.instance, { respawn: false });
    const croak = CROAKS[randomBetween(0, CROAKS.length - 1)];
    if (croak) {
        toad.say(croak);
    }
    const towards = freeTileAround(player, from, 1, 1);
    if (towards) {
        const away = from.clone();
        away.x += (towards.x - from.x) * HOPS_OFF_TICKS;
        away.y += (towards.y - from.y) * HOPS_OFF_TICKS;
        toad.walkTo(away);
    }
    await schedule(HOPS_OFF_TICKS);
    activeWorld.deregisterNpc(toad);
};

const release = (player: Player, slots: number[]): void => {
    for (const slot of slots) {
        player.inventory.remove(slot);
        player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, null);
        void hopOff(player);
    }
    const one = slots.length === 1;
    if (randomBetween(1, CHEER_ONE_IN) === 1) {
        player.forceChat(one ? 'Free the fatsy toady!' : 'Free the fatsy toadies!');
    }
    player.sendMessage(`You release the ${one ? 'toad and see it' : 'toads and see them'} hop off into the distance.`);
};

const releaseOne: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    if (getItemFromContainer(itemId, itemSlot, player.inventory)) {
        release(player, [itemSlot]);
    }
};

const releaseAll: itemInteractionActionHandler = ({ player }) => {
    const toad = gameId(BLOATED_TOAD);
    const slots = player.inventory.items.flatMap((item, slot) => (item?.itemId === toad ? [slot] : []));
    if (slots.length > 0) {
        release(player, slots);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:release_toads',
    hooks: [
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: BLOATED_TOAD, options: 'release', handler: releaseOne },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: BLOATED_TOAD, options: 'release-all', handler: releaseAll },
    ],
};

export default plugin;
