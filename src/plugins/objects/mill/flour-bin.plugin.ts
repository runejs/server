import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import { arriveDelayFor, type objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { soundIds } from '@engine/world/config/sound-ids';
import type { ObjectConfig } from '@runejs/filestore';

async function flourBin(details: { objectConfig: ObjectConfig; player: Player }): Promise<void> {
    const { player, objectConfig } = details;

    if (!details.player.savedMetadata['mill-flour']) {
        player.sendMessage(
            `The ${(objectConfig.name || '').toLowerCase()} is already empty. You need to place wheat in the hopper upstairs `,
        );
        player.sendMessage(`first.`);
    } else {
        // Lost City 377's take_flour_bin: an empty bin answers a tick sooner
        await arriveDelayFor(player)();
        if (player.hasItemInInventory(gameId('rs:pot'))) {
            player.playSound(soundIds.potContentModified);
            player.removeFirstItem(gameId('rs:pot'));
            player.giveItem(gameId('rs:pot_of_flour'));
            details.player.savedMetadata['mill-flour'] -= 1;
            // Lost City 377's windmills.rs2, which lists them as OSRS's
            player.sendMessage(
                details.player.savedMetadata['mill-flour'] > 0
                    ? 'You fill a pot with flour from the bin.'
                    : 'You fill a pot with the last of the flour in the bin.',
            );
        } else {
            player.sendMessage('You need an empty pot to hold the flour in.');
        }
    }

    updateBin(details);
}

export const updateBin: playerInitActionHandler = details => {
    const count = (details.player.savedMetadata['mill-flour'] || 0) === 0 ? 0 : 1;
    details.player.outgoingPackets.updateClientConfig(695, count);
};

const actionInteract: objectInteractionActionHandler = details => flourBin(details);

const actionItem: itemOnObjectActionHandler = details => flourBin(details);

export default {
    pluginId: 'rs:flour_bin',
    hooks: [
        {
            type: 'item_on_object',
            objectIds: ['rs:object/1781', 'rs:object/5792', 'rs:object/1782'],
            itemIds: [gameId('rs:pot')],
            walkTo: true,
            handler: actionItem,
        },
        {
            type: 'player_init',
            handler: updateBin,
        },
        {
            type: 'object_interaction',
            objectIds: ['rs:object/1781', 'rs:object/1782'],
            options: ['empty'],
            walkTo: true,
            handler: actionInteract,
        },
    ],
};
