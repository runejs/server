import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';

export const NAILS = 'rs:finger_nails';
export const ROBE = 'rs:old_robe';
export const DAGGER = 'rs:damaged_dagger';
export const ARMOUR = 'rs:unusual_armour';
export const EYE_PATCH = 'rs:tattered_eye_patch';

export const RELIC = 'rs:ogre_relic';
/** Og's, Grew's and Toban's. */
export const Part = { og: 'rs:relic_part_1', grew: 'rs:relic_part_2', toban: 'rs:relic_part_3' } as const;
export const TOBANS_KEY = 'rs:toban_s_key';
export const OGS_GOLD = 'rs:gold';
export const TOOTH = 'rs:ogre_tooth';
export const DRAGON_BONES = 'rs:bones_dragon';

export const GOLD_BAR = 'rs:gold_bar';
export const ROCK_CAKE = 'rs:rock_cake';
export const DEATH_RUNE = 'rs:death_rune';
export const SKAVID_MAP = 'rs:skavid_map';
export const NIGHTSHADE = 'rs:nightshade';

export const OGRE_POTION = 'rs:potion:2394';
export const MAGIC_POTION = 'rs:magic_ogre_potion';
export const SPELL_SCROLL = 'rs:spell_scroll';

/** Grew's, the mad skavid's, the shamans' and the rock's. */
export const Crystal = { grew: 'rs:crystal', skavid: 'rs:crystal:2381', shaman: 'rs:crystal:2382', rock: 'rs:crystal:2383' } as const;
const CRYSTALS = Object.values(Crystal);

export const holds = (player: Player, key: string): boolean => player.inventory.has(key);
export const holdsAllCrystals = (player: Player): boolean => CRYSTALS.every(key => holds(player, key));
/** Every one of them, out of the bank too. */
export const givesUpCrystals = (player: Player): void => {
    for (const key of CRYSTALS) {
        for (const container of [player.inventory, player.bank]) {
            for (let slot = container.findIndex(key); slot !== -1; slot = container.findIndex(key)) {
                container.remove(slot);
            }
        }
    }
};

export const gives = (player: Player, key: string, amount = 1): void => giveOrDrop(player, { itemId: gameId(key), amount });
/** One of what they hold for something else, of a stack as well, or neither if they hold it no more. */
export const swaps = (player: Player, key: string, ...others: string[]): boolean => {
    if (!holds(player, key)) {
        return false;
    }
    takeOne(player, key);
    others.forEach(other => gives(player, other));
    return true;
};
