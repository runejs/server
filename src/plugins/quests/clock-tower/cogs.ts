import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ItemOnWorldItemAction } from '@engine/action/pipe/item-on-world-item.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldItem } from '@engine/world/items/world-item';
import type { PickupRule } from '@plugins/items/item-rules';
import { handler as pickUp } from '@plugins/items/pickup-item.plugin';
import { COGS, type Cog, Stage, cogItem, isDone, places, stageOf, stateOf, update } from './stages';

/** The four cogs in the cellars, off the ground and onto their spindles: Lost City 377's cogs.rs2 and quest_cog_spindles.rs2. */
const ICE_GLOVES = 'rs:ice_gloves';
export const BUCKET_OF_WATER = 'rs:bucket_of_water';
const BUCKET = 'rs:bucket';

const cogOf = (itemId: number): Cog | undefined => COGS.find(cog => gameId(cogItem(cog)) === itemId);

/** Why they may not have a cog now, of whatever colour. */
const refusalFor = (player: Player): string | undefined => {
    if (stageOf(player) === Stage.notStarted) {
        return 'You must speak to Brother Kojo to begin this quest.';
    }
    if (isDone(player)) {
        return 'You have already completed this quest.';
    }
    if (COGS.some(cog => player.inventory.has(cogItem(cog)))) {
        return 'The cogs are too heavy to carry more than one at a time.';
    }
    return undefined;
};

/** The black cog lies in the fire: taken with the ice gloves on, or not. */
const takesFromFire = async (player: Player, worldItem: WorldItem): Promise<void> => {
    if (!player.isItemEquipped(ICE_GLOVES)) {
        await dialogue([player], [text => `The cog is red hot from the flames.\nYou cannot pick it up.`]);
        return;
    }
    update(player, { isCooled: true });
    const itemDetails = findItem(worldItem.itemId);
    if (
        (await dialogue([player], [text => `The ice gloves cool down the cog.\nYou can carry it now.`])) &&
        itemDetails &&
        !worldItem.removed
    ) {
        await pickUp({ player, worldItem, itemDetails });
    }
};

export const guardsTheCogs: PickupRule = (player, itemId, worldItem) => {
    const cog = cogOf(itemId);
    if (!cog) {
        return undefined;
    }
    const refusal = refusalFor(player);
    if (refusal) {
        return [refusal];
    }
    if (cog === 'black' && !stateOf(player).isCooled) {
        void takesFromFire(player, worldItem);
        return [];
    }
    return undefined;
};

export const poursWater = async ({ player, usedSlot }: ItemOnWorldItemAction): Promise<void> => {
    const refusal = refusalFor(player);
    if (refusal) {
        player.sendMessage(refusal);
        return;
    }
    player.inventory.remove(usedSlot);
    player.giveItem(BUCKET);
    update(player, { isCooled: true });
    await dialogue([player], [text => `You pour water over the cog.\nIt quickly cools down enough to take.`]);
};

/** The spindle for each cog, one on each floor. Beside each stand the three of 25 to 28 that take none. */
export const SPINDLES: Record<Cog, number> = { red: 29, black: 30, white: 31, blue: 32 };
export const WRONG_SPINDLES = [25, 26, 27, 28];

export const fitsCog = ({ player, item, object }: ItemOnObjectAction): void => {
    const cog = cogOf(item.itemId);
    if (!cog) {
        return;
    }
    if (object.objectId !== SPINDLES[cog]) {
        player.sendMessage("The cog doesn't seem to fit.");
        return;
    }
    if (stateOf(player).placed.includes(cog)) {
        player.sendMessage('You have already placed a cog here.');
        return;
    }
    if (player.removeFirstItem(cogItem(cog)) === -1) {
        return;
    }
    player.sendMessage('The cog fits perfectly.');
    places(player, cog);
};
