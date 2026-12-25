import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';

/**
 * What the TzHaar owe a player for their fights: noted in the player's own save in the moment it is won, and handed over once they stand
 * outside, so that neither a full inventory (the rest falls where they stand), nor a lost connection, nor a stopped server takes it.
 */
interface Dues {
    tokkul: number;
    cape: boolean;
}

const DUES_KEY = 'tzhaarDues';
const TOKKUL = 'rs:tokkul';
const FIRE_CAPE = 'rs:fire_cape';

const duesOf = (player: Player): Dues => (player.savedMetadata[DUES_KEY] as Dues | undefined) ?? { tokkul: 0, cape: false };

export const owe = (player: Player, { tokkul, cape = false }: { tokkul: number; cape?: boolean }): void => {
    if (tokkul > 0 || cape) {
        const before = duesOf(player);
        player.savedMetadata[DUES_KEY] = { tokkul: before.tokkul + tokkul, cape: before.cape || cape } satisfies Dues;
    }
};

export const hasFireCape = (player: Player): boolean => {
    const cape = gameId(FIRE_CAPE);
    return [player.inventory, player.equipment, player.bank].some(items => items.has(cape));
};

/** Hands over what is owed so many ticks from now, or once whatever walks the player through a door has let them go. */
export const payDues = async (player: Player, after = 1): Promise<void> => {
    await activeWorld.ticks(after);
    while (!player.hasLeft && player.lock.has('cutscene')) {
        await activeWorld.ticks(1);
    }
    if (player.hasLeft) {
        return;
    }
    const { tokkul, cape } = duesOf(player);
    delete player.savedMetadata[DUES_KEY];
    if (tokkul > 0) {
        giveOrDrop(player, { itemId: gameId(TOKKUL), amount: tokkul });
    }
    if (cape) {
        giveOrDrop(player, { itemId: gameId(FIRE_CAPE), amount: 1 });
    }
};
