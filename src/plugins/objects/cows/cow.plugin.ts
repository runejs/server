import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, Emote, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { animationIds } from '@engine/world/config/animation-ids';
import { objectIds } from '@engine/world/config/object-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import { type Area, areaContains } from '@engine/world/map/area';
import type { Position } from '@engine/world/position';

/** Gillie Groats' field by Lumbridge, where she speaks up (Lost City 377's cow_milking.rs2). */
const GILLIES_FIELD: Area = { x: 3248, y: 3272, w: 8, h: 8, level: 0 };

/** What she says to someone milking without a bucket: OSRS recording 3179, t11994-12001, with its faces. */
const neverMilked: DialogueTree = [
    gillie => [Emote.LAUGH, `Tee hee! You've never milked a cow before, have you?`],
    player => [Emote.POMPOUS, `Erm... No. How could you tell?`],
    gillie => [Emote.LAUGH, `Because you're spilling milk all over the floor. What a waste! You need something to hold the milk.`],
    player => [Emote.GENERIC, `Ah yes, I really should have guessed that one, shouldn't I?`],
    gillie => [Emote.LAUGH, `You're from the city, aren't you... Try it again with an empty bucket.`],
    player => [Emote.GENERIC, `Right, I'll do that.`],
];

const milkCow = async ({ player, position }: { player: Player; position: Position }): Promise<void> => {
    if (player.hasItemInInventory(gameId('rs:bucket'))) {
        player.playAnimation(animationIds.milkCow);
        player.playSound(soundIds.milkCow);
        player.removeFirstItem(gameId('rs:bucket'));
        player.giveItem(gameId('rs:bucket_of_milk'));
        // Lost City 377's cow_milking.rs2: OSRS's and RuneScape Classic's
        player.sendMessage('You milk the cow.');
        return;
    }
    if (!areaContains(GILLIES_FIELD, position)) {
        player.sendMessage(`You'll need an empty bucket to collect the milk.`);
        return;
    }
    await dialogue([player, { npc: 'rs:gillie_groats', key: 'gillie' }], neverMilked);
};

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
