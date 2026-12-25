import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { EMPTY_NEST, RING_NEST, WYSONS_SEED_NEST, type Weighted, pickWeighted } from '@plugins/skills/woodcutting/birds-nest.constants';

/**
 * What Wyson gives for the pieces of the Giant Mole: a bird's nest for each skin and each claw, with nothing in it, a ring or seeds
 * (tip.it's page of the mole, October 2006; Jagex's own, 2749, has him give the nests he finds while gardening). He takes all there are;
 * notes he took from 2 October 2014 on.
 */
const MOLE_PARTS = ['rs:mole_claw', 'rs:mole_skin'];

// UNVERIFIED (WL-3): the shares are those of OSRS, as Jagex's Mod Ash gave them on 25 October 2019. tip.it names the three sorts, not
// how often each came; a count of 2006 would settle it.
export const NESTS_FOR_MOLE_PARTS: readonly Weighted[] = [
    { item: WYSONS_SEED_NEST, weight: 72 },
    { item: RING_NEST, weight: 20 },
    { item: EMPTY_NEST, weight: 8 },
];

export const carriesMoleParts = (player: Player): boolean => MOLE_PARTS.some(part => player.inventory.has(gameId(part)));

export const tradeMoleParts = (player: Player): void => {
    for (const part of MOLE_PARTS) {
        while (player.removeFirstItem(gameId(part)) !== -1) {
            giveOrDrop(player, { itemId: gameId(pickWeighted(NESTS_FOR_MOLE_PARTS).item), amount: 1 });
        }
    }
};
