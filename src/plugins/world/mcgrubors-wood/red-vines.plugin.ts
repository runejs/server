import type { ObjectRef } from '@engine/action/hook/hook-refs';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';

/**
 * The red vines of McGrubor's Wood, whose worms the Fishing Contest and A Fairy Tale want: checked, or dug at with a spade, one gives a
 * worm every time. Lost City 377's mcgrubors_wood.rs2, with the spade's sound that every recorded dig has; the vines are the eight of
 * the OSRS wiki's Vine (McGrubor's Wood).
 *
 * UNVERIFIED (MF-184): the words. The first line is Lost City's alone, which also spells the second "amoungst"; OSRS's transcript has
 * the other three as here. A film of 2006-07 of somebody digging there would settle them.
 */
const VINES = [58, 2013, 2989, 2990, 2991, 2992, 2993, 2994].map((id): ObjectRef => `rs:object/${id}`);
const SPADE = 'rs:spade';
const WORM = 'rs:red_vine_worm';
const DIG = { animation: 830, sound: 'rs:sound/digspade' } as const;

const digForWorm = async ({ player }: { player: Player }): Promise<void> => {
    if (!player.hasItemInInventory(SPADE)) {
        player.sendMessage('You need a spade to dig up this vine.');
        return;
    }
    player.playAnimation(DIG.animation);
    player.playSound(DIG.sound);
    player.sendMessage('You use your spade with the vine.');
    await player.delayManager.scriptDelay(0);
    player.sendMessage('You dig in amongst the vines.');
    player.sendMessage('You find a red vine worm.');
    const worm = { itemId: gameId(WORM), amount: 1 };
    if (!player.inventory.canFit(worm)) {
        player.sendMessage('You do not have enough space to carry this.');
        return;
    }
    player.inventory.add(worm);
};

export default {
    pluginId: 'rs:red_vines',
    hooks: [
        { type: 'object_interaction', objectIds: VINES, options: 'check', walkTo: true, handler: digForWorm },
        { type: 'item_on_object', objectIds: VINES, itemIds: SPADE, walkTo: true, handler: digForWorm },
    ],
} satisfies ContentPlugin;
