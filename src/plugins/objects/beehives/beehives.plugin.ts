import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';

/**
 * The beehives between Catherby and Camelot (27 February 2002), whose wax makes candles: insect repellent drives the bees
 * off for one bucket of it, and without it they sting. Lost City 377's bees.rs2, whose sting is from a video of the old game.
 *
 * UNVERIFIED (OO-4): the other lines. The OSRS wiki's Transcript:Beehive has the same steps with newer words for most of
 * them ("You succeed in filling your bucket! ..."), and draws the items beside the boxes. A video from 2006 would settle
 * which are the old ones.
 */
const BEEHIVE = 'rs:object/68';
const BUCKET = 'rs:bucket';
const REPELLENT = 'rs:insect_repellent';
const FLAMES = ['rs:tinderbox', 'rs:lit_torch', 'rs:lit_candle', 'rs:lit_black_candle'];
const STING = 2;

/** Whether the player's bees are off, kept in the save (377's beehive_free, scope=perm). */
const BEES_GONE = 'beesGone';

const box = (player: Player, line: string): Promise<boolean> => dialogue([player], [text => line]);

const takeWax = async (player: Player): Promise<void> => {
    if (player.savedMetadata[BEES_GONE] !== true) {
        player.sendMessage('Suddenly bees fly out of the hive and sting you.');
        dealDamage(player, { damage: STING });
        return;
    }
    if (!(await box(player, 'You try to get some wax from the beehive.')) || player.removeFirstItem(gameId(BUCKET)) === -1) {
        return;
    }
    giveOrDrop(player, { itemId: gameId('rs:bucket_of_wax'), amount: 1 });
    delete player.savedMetadata[BEES_GONE];
    if (await box(player, 'You get some wax from the hive.')) {
        await box(player, 'The bees fly back to the hive as the repellent wears off.');
    }
};

const takeFrom: objectInteractionActionHandler = async ({ player }) => {
    if (player.inventory.has(gameId(BUCKET))) {
        await takeWax(player);
    } else {
        await box(player, "You'd need a suitable container to carry the wax in.");
    }
};

const repel: itemOnObjectActionHandler = async ({ player }) => {
    if (player.savedMetadata[BEES_GONE] === true) {
        await box(player, 'You pour insect repellent on the beehive again. The bees have already left.');
        return;
    }
    player.savedMetadata[BEES_GONE] = true;
    await box(player, 'You pour insect repellent on the beehive. You see bees leaving the hive.');
};

const plugin: ContentPlugin = {
    pluginId: 'rs:beehives',
    hooks: [
        { type: 'object_interaction', objectIds: BEEHIVE, options: 'take-from', walkTo: true, handler: takeFrom },
        { type: 'item_on_object', objectIds: BEEHIVE, itemIds: BUCKET, walkTo: true, handler: ({ player }) => void takeWax(player) },
        { type: 'item_on_object', objectIds: BEEHIVE, itemIds: REPELLENT, walkTo: true, handler: repel },
        {
            type: 'item_on_object',
            objectIds: BEEHIVE,
            itemIds: FLAMES,
            walkTo: true,
            handler: ({ player }) => player.sendMessage('Burning the hive would be a rather extreme measure for repelling bees.'),
        },
    ],
};

export default plugin;
