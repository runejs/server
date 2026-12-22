import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { gameId } from '@engine/config/item-keys';
import { random, randomBetween } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { animationIds } from '@engine/world/config/animation-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import { giveOrDrop } from '@plugins/items/give-or-drop';

/**
 * Shearing takes a tick, during which the player is delayed; the sheep gets away one time in three.
 */
const SHEAR_TICKS = 1;
const ESCAPE_CHANCE = 1 / 3;
const ESCAPE_STEPS = 5;
/**
 * A shorn sheep grows its wool back after this many ticks; a sheep bleats about this often, one time in three.
 */
const WOOL_MIN_TICKS = 10;
const WOOL_MAX_TICKS = 29;
const BLEAT_CHANCE = 1 / 3;

/**
 * An NPC's own scripts run on its queue, so a wait ends with the NPC: the queue rejects when it is destroyed.
 */
const npcWait = async (npc: Npc, ticks: number): Promise<boolean> => {
    try {
        await npc.tickQueue.requestTicks({ ticks });
        return npc.exists;
    } catch {
        return false;
    }
};

/**
 * Every so often a sheep bleats, each at its own rhythm, for as long as it exists.
 */
export const bleat = async (npc: Npc): Promise<void> => {
    while (await npcWait(npc, randomBetween(WOOL_MIN_TICKS, WOOL_MAX_TICKS))) {
        if (random() < BLEAT_CHANCE) {
            npc.say(`Baa!`);
            npc.playSound(soundIds.sheepBaa);
        }
    }
};

const initAction: npcInitActionHandler = ({ npc }) => {
    bleat(npc);
};

export const shearAction: itemOnNpcActionHandler = async ({ player, npc }) => {
    player.playAnimation(animationIds.shearSheep);
    player.playSound(soundIds.shearSheep);
    // Face the player so it does not look odd once they walk away.
    npc.face(player.position);
    await player.delayManager.applyDelay(SHEAR_TICKS);

    if (random() < ESCAPE_CHANCE) {
        player.sendMessage('The sheep manages to get away from you!');
        npc.forceMovement(player.faceDirection, ESCAPE_STEPS);
        return;
    }

    player.sendMessage('You get some wool.');
    giveOrDrop(player, { itemId: gameId('rs:wool'), amount: 1 });
    npc.say('Baa!');
    npc.playSound(soundIds.sheepBaa);
    npc.transformInto('rs:naked_sheep');
    if (await npcWait(npc, randomBetween(WOOL_MIN_TICKS, WOOL_MAX_TICKS))) {
        npc.transformInto('rs:sheep');
    }
};

export default {
    pluginId: 'rs:sheep_shearing',
    hooks: [
        {
            type: 'npc_init',
            npcs: 'rs:sheep',
            handler: initAction,
        },
        {
            type: 'item_on_npc',
            npcs: 'rs:sheep',
            itemIds: [gameId('rs:shears'), gameId('rs:shears:5603')],
            walkTo: true,
            handler: shearAction,
        },
    ],
};
