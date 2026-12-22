import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';

/** Clears the pack and fills it: the stacks named, then jugs in every slot left. */
export const fillPack = (player: Player, stacks: Record<string, number> = {}): void => {
    player.inventory.clear();
    for (const [key, amount] of Object.entries(stacks)) {
        player.giveItem({ itemId: gameId(key), amount });
    }
    while (player.inventory.hasSpace()) {
        player.giveItem(gameId('rs:jug'));
    }
};

/** How many of an item lie on the ground at the player's feet, theirs. */
export const atFeet = (player: Player, key: string): number =>
    player.instance
        .getTileModifications(player.position)
        .mods.worldItems.filter(item => item.itemId === gameId(key) && item.owner === player && item.position.equals(player.position))
        .reduce((sum, item) => sum + item.amount, 0);
