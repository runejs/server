import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { standsFor } from '@engine/world/script-length';
import { showStage } from '../staged-object';

/**
 * Brimhaven's pineapple plants: five pineapples, one a click, all back 500 ticks after the last pick (Lost City 377's
 * `pineapple_plants.rs2`).
 */
/** Five pineapples on the plant down to one; the next object after each has one fewer. */
const PLANTS = ['rs:object/1408', 'rs:object/1409', 'rs:object/1410', 'rs:object/1411', 'rs:object/1412'];
const NONE_LEFT = 'rs:object/1413';
const REGROW_TICKS = standsFor(500);

const pick: objectInteractionActionHandler = ({ player, object }) => {
    if (player.inventory.isFull()) {
        player.sendMessage("You don't have enough room in your inventory.");
        return;
    }
    void showStage(player.instance, object, object.objectId + 1, REGROW_TICKS);
    player.giveItem('rs:pineapple');
    player.sendMessage('You pick a pineapple.');
    player.playSound('rs:sound/pick');
};

const noneLeft: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('There are no pineapples left on this plant.');
};

export default {
    pluginId: 'rs:pineapple_plants',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: PLANTS,
            options: ['pick'],
            walkTo: true,
            handler: pick,
        },
        { type: 'object_interaction', objectIds: [NONE_LEFT], options: ['pick'], walkTo: true, handler: noneLeft },
    ],
} as ContentPlugin;
