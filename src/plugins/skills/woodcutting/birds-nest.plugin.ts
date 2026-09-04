import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { EMPTY_NEST, SEARCHABLE_NESTS, nestContents } from './birds-nest.constants';

/**
 * Searching a bird's nest: what was inside comes out, and the nest is left empty in the same slot.
 */

const withArticle = (name: string): string => (/^[aeiou]/i.test(name) ? `an ${name.toLowerCase()}` : `a ${name.toLowerCase()}`);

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
        player.sendMessage("You don't have enough inventory space to take what's in the nest.");
        return;
    }

    const empty = findItem(EMPTY_NEST);
    const found = findItem(contents);
    if (!empty || !found) {
        return;
    }

    player.inventory.set(itemSlot, { itemId: empty.gameId, amount: 1 });
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, itemSlot, { itemId: empty.gameId, amount: 1 });
    player.giveItem(found.gameId);
    player.sendMessage(`You take ${withArticle(found.name)} out of the nest.`);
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
