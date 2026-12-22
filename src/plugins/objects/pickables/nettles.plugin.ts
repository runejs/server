import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';

/**
 * Nettles, for Ghosts Ahoy's tea (15 February 2005). The lines are the OSRS wiki's transcript, and the picking's
 * animation, sounds and two ticks are recorded (cap3299 t17245-17247, cap1768 t10167-10169). They are back after
 * thirteen ticks (OSRS wiki).
 */
const NETTLES = [
    'rs:object/1181',
    'rs:object/5253',
    'rs:object/5254',
    'rs:object/5255',
    'rs:object/5256',
    'rs:object/5257',
    'rs:object/5258',
];
const PICK_ANIMATION = 827;
const PICK_SOUND = 'rs:sound/pick';
const PICK_TICKS = 2;
const REGROW_TICKS = 13;
/** "Up to 2 Hitpoints of damage", with a green splat and no poison (OSRS wiki). */
const STING_MOST = 2;

/**
 * UNVERIFIED (NE-1): "gloves" is anything worn on the hands that is named gloves, as 2009scape reads it; whether gauntlets
 * or vambraces kept the stings off in 2006 is unknown. A guide to Ghosts Ahoy of 2005-07 that names what works would
 * settle it.
 */
const wearsGloves = (player: Player): boolean => {
    const hands = player.getEquippedItem('hands');
    return !!hands && /glove/i.test(findItem(hands.itemId)?.name ?? '');
};

export const pickNettles: objectInteractionActionHandler = async ({ player, object }) => {
    // Onto the nettles, picked or not (OSRS wiki; with the animation, cap3299 t17245)
    player.walkingQueue.stepOnto(new Position(object.x, object.y, object.level));
    if (player.inventory.isFull()) {
        player.sendMessage("You can't carry any more nettles.");
        return;
    }
    if (!wearsGloves(player)) {
        player.sendMessage('You have been stung by the nettles!');
        dealDamage(player, { damage: randomBetween(0, STING_MOST), kind: 'poison' });
        return;
    }
    player.playAnimation(PICK_ANIMATION);
    player.playSound(PICK_SOUND);
    await player.delayManager.applyDelay(PICK_TICKS);

    player.sendMessage('You pick a handful of nettles.');
    player.playSound(PICK_SOUND);
    player.instance.hideGameObjectTemporarily(object, REGROW_TICKS);
    giveOrDrop(player, { itemId: gameId('rs:nettles'), amount: 1 });
};

export default {
    pluginId: 'rs:nettles',
    hooks: [{ type: 'object_interaction', objectIds: NETTLES, options: ['pick'], walkTo: true, handler: pickNettles }],
} as ContentPlugin;
