import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';

/**
 * The two crates of the mine that have a chisel for whoever came without one ("in a box near the water valve across from the lift", tip.it,
 * 22 July 2006). hauntedmine_chisel_crate.rs2.
 */
export const searchChiselCrate: objectInteractionActionHandler = async ({ player }) => {
    await dialogue(
        [player],
        [
            // UNVERIFIED (CQ-104): these words; Lost City made them up after the bucket crate of Merlin's Crystal
            text => 'There are chisels in the crate.\nWould you like a chisel?',
            options => [
                'Yes.',
                [text => 'You take a chisel.', execute(() => giveOrDrop(player, { itemId: gameId('rs:chisel'), amount: 1 }))],
                'No.',
                [],
            ],
        ],
    );
};
