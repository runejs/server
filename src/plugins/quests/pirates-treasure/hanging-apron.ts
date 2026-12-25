import type { spawnedItemInteractionHandler } from '@engine/action/pipe/spawned-item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { PICKUP_TABLE, WHITE_APRON } from './stages';

/**
 * The apron that hangs in Gerrant's shop in Port Sarim, for whoever would work for Wydin: an item of its own in the cache, with the look of
 * the one on the hook (object 15042), which gives an ordinary one. Everything but its return is recorded in OSRS (465, ticks 6432 to
 * 6695); it is back ten ticks later by the OSRS wiki, and so are the words of a spell that cannot have it.
 */
export const HANGING_APRON = 'rs:white_apron:7957';
const REACHES_AFTER = 1;
const HAS_IT_AFTER = 2;

export const takeHangingApron: spawnedItemInteractionHandler = async ({ player, worldItem }) => {
    try {
        await player.delayManager.scriptDelay(REACHES_AFTER);
        if (player.hasItemOnPerson(WHITE_APRON)) {
            player.sendMessage('You already have one of those.');
            return;
        }
        if (!player.inventory.hasSpace()) {
            player.sendMessage("You don't have enough inventory space to hold that item.");
            return;
        }
        player.playAnimation(PICKUP_TABLE);
        player.playSound('rs:sound/pick2');
        await player.delayManager.applyDelay(HAS_IT_AFTER);
    } catch {
        return;
    }
    // Somebody else had it meanwhile
    if (worldItem.removed) {
        return;
    }
    worldItem.instance.despawnWorldItem(worldItem);
    player.giveItem(gameId(WHITE_APRON));
    player.sendMessage('You take an apron. It feels freshly starched and smells of laundry.');
};
