import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { EMPTY_NEST, SEARCHABLE_NESTS, SEED_TAKEN, nestContents } from './birds-nest.constants';

/**
 * Searching a bird's nest: what was inside comes out, and the nest is left empty in the same slot.
 */

const searchNest: itemInteractionActionHandler = ({ player, itemSlot, itemDetails, option }) => {
    if (option !== 'search') {
        return;
    }

    const contents = nestContents(itemDetails.key);
    if (!contents) {
        return;
    }

    // The nest stays, emptied, in its slot; what was inside needs a slot of its own.
    if (!player.inventory.hasSpace()) {
        void dialogue([player], [text => "Your inventory is too full to take anything out of the bird's nest."]);
        return;
    }

    const empty = findItem(EMPTY_NEST);
    const found = findItem(contents.item);
    if (!empty || !found) {
        return;
    }

    player.inventory.set(itemSlot, { itemId: empty.gameId, amount: 1 });
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, itemSlot, { itemId: empty.gameId, amount: 1 });
    player.giveItem({ itemId: found.gameId, amount: contents.amount ?? 1 });
    if (SEED_TAKEN[contents.item]) {
        player.sendMessage(`You take ${SEED_TAKEN[contents.item]} out of the bird's nest.`);
    }
};

export default {
    pluginId: 'rs:woodcutting_birds_nest',
    hooks: [
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            options: 'search',
            itemIds: SEARCHABLE_NESTS.map(tag => findItem(tag)?.gameId).filter((id): id is number => typeof id === 'number'),
            handler: searchNest,
        },
    ],
} as ContentPlugin;
