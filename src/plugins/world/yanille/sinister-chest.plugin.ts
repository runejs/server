import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { standsFor } from '@engine/world/script-length';
import { poison, poisonOf } from '@plugins/combat/core/poison';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { showStage } from '@plugins/objects/staged-object';

/**
 * The sinister chest in the skeletons' room of Yanille's Agility Dungeon, which Salarin the Twisted's key opens: Lost City 377's
 * agility_dungeon.rs2. A film of July 2014 (A4crb0CaneU, 4:44, 1.8 times too fast), from before anything about the chest was
 * changed, shows its words with their missing capital and full stop, their order, the wait of four ticks, the lid up for four,
 * and nobody moving a hand. Jagex's manual names the same nine herbs (article 2061).
 */
const CHEST = 'rs:object/377';
const OPEN_CHEST = 3368;
const KEY = 'rs:sinister_key';
const LOCKED = 'rs:sound/locked';
// UNVERIFIED (MT-64), heard in no recording and on no film: gas_hiss by Lost City 377 alone.
const GAS = 'rs:sound/gas_hiss';
/** Lost City's p_delay(3), and its loc_change for 5. */
const UNLOCKING = 3;
const OPEN_TICKS = standsFor(5);
/**
 * UNVERIFIED (MF-89): 27 is Lost City 377's, so a first hit of 6; Jagex's manual says only that it poisons, and the film's player
 * drinks an antidote before it hits. A film or recording of the poison's first hit would settle it.
 */
const POISON = 27;
const HERBS: [key: string, amount: number][] = [
    ['rs:grimy_harralander', 2],
    ['rs:grimy_ranarr', 3],
    ['rs:grimy_irit', 1],
    ['rs:grimy_avantoe', 1],
    ['rs:grimy_kwuarm', 1],
    ['rs:grimy_torstol', 1],
];

const open: objectInteractionActionHandler = ({ player }) => {
    player.playSound(LOCKED);
    player.sendMessage('The chest is locked.');
};

const unlock: itemOnObjectActionHandler = async ({ player, object, item }) => {
    if (item.itemId !== gameId(KEY)) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    player.sendMessage('you unlock the chest with your key...');
    try {
        await player.delayManager.scriptDelay(UNLOCKING);
    } catch {
        return;
    }
    if (player.removeFirstItem(KEY) === -1) {
        return;
    }
    player.sendMessage('A foul gas seeps from the chest');
    player.playSound(GAS);
    if (poisonOf(player) < 0) {
        player.sendMessage('Luckily your poison antidote saves you from harm.');
    } else {
        poison(player, POISON);
    }
    player.sendMessage('You find a lot of herbs in the chest...');
    for (const [key, amount] of HERBS) {
        for (let given = 0; given < amount; given++) {
            giveOrDrop(player, { itemId: gameId(key), amount: 1 });
        }
    }
    void showStage(player.instance, object, OPEN_CHEST, OPEN_TICKS);
};

export default {
    pluginId: 'rs:sinister_chest',
    hooks: [
        { type: 'object_interaction', objectIds: CHEST, options: 'open', walkTo: true, handler: open },
        { type: 'item_on_object', objectIds: [CHEST], walkTo: true, handler: unlock },
    ],
};
