import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem, findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { DialogueEmote, dialogueAction } from '@engine/world/actor/player/dialogue-action';
import type { Player } from '@engine/world/actor/player/player';
import { animationIds } from '@engine/world/config/animation-ids';
import { objectIds } from '@engine/world/config/object-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import type { ObjectConfig } from '@runejs/filestore';

function milkCow(details: { objectConfig: ObjectConfig; player: Player }): void {
    const { player } = details;
    const emptyBucketItem = findItem(gameId('rs:bucket'));
    // TODO: `findItem` should probably throw this error internally.
    if (emptyBucketItem === null) {
        throw new Error('Failed to milk cow as no item matching bucket was found.');
    }

    if (player.hasItemInInventory(gameId('rs:bucket'))) {
        player.playAnimation(animationIds.milkCow);
        player.playSound(soundIds.milkCow);
        player.removeFirstItem(gameId('rs:bucket'));
        player.giveItem(gameId('rs:bucket_of_milk'));
        // Lost City 377's cow_milking.rs2: OSRS's and RuneScape Classic's
        player.sendMessage('You milk the cow.');
    } else {
        const gilleGroats = findNpc('rs:gillie_groats');
        const gillieId = gilleGroats.gameId;

        dialogueAction(player)
            .then(async d => d.npc(gillieId, DialogueEmote.LAUGH_1, [`Tee hee! You've never milked a cow before, have you?`]))
            .then(async d => d.player(DialogueEmote.CALM_TALK_1, ['Erm... No. How could you tell?']))
            .then(async d =>
                d.npc(gillieId, DialogueEmote.LAUGH_2, [
                    `Because you're spilling milk all over the floor. What a`,
                    'waste! You need something to hold the milk.',
                ]),
            )
            .then(async d => d.player(DialogueEmote.CONSIDERING, [`Ah yes, I really should have guessed that one, shouldn't`, 'I?']))
            .then(async d =>
                d.npc(gillieId, DialogueEmote.LAUGH_2, [
                    `You're from the city aren't you... Try it again with a`,
                    `${emptyBucketItem.name.toLowerCase()}.`,
                ]),
            )
            .then(async d => d.player(DialogueEmote.CALM_TALK_2, [`Right, I'll do that.`]))
            .then(d => {
                d.close();
            });
    }
}

export const actionItem: itemOnObjectActionHandler = details => milkCow(details);

export const actionInteract: objectInteractionActionHandler = details => milkCow(details);

export default {
    pluginId: 'rs:cow_milking',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: objectIds.milkableCow,
            options: 'milk',
            walkTo: true,
            handler: actionInteract,
        },
        {
            type: 'item_on_object',
            objectIds: objectIds.milkableCow,
            itemIds: gameId('rs:bucket'),
            walkTo: true,
            handler: actionItem,
        },
    ],
};
