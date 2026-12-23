import { findShop } from '@engine/config/config-handler';
import type { Shop } from '@engine/config/shop-config';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { isMaster, skillsMastered } from './skillcape-sale';

/**
 * The shops that sell their skill's cape, by the skill. Nothing is said of it in the talk: whoever has mastered the skill finds the
 * cape at the end of the row (data/config/shops/skillcapes.json).
 *
 * UNVERIFIED (MR-35): that Aubury and the Ranging Guild's armour salesman sell theirs so is the OSRS wiki's. A film of either shop
 * open to a master, from 2006-07, would settle it.
 */
const CAPE_SHOPS: Record<string, { skill: SkillName; withCape: string; withTrimmed: string }> = {
    'rs:shop/magicguildshop2': {
        skill: 'magic',
        withCape: 'rs:shop/magicguildshop2:cape',
        withTrimmed: 'rs:shop/magicguildshop2:cape_t',
    },
    'rs:auburys_rune_shop': {
        skill: 'runecrafting',
        withCape: 'rs:auburys_rune_shop:cape',
        withTrimmed: 'rs:auburys_rune_shop:cape_t',
    },
    'rs:shop/ranging_guild_armourshop': {
        skill: 'ranged',
        withCape: 'rs:shop/ranging_guild_armourshop:cape',
        withTrimmed: 'rs:shop/ranging_guild_armourshop:cape_t',
    },
};

/** The shop as this player finds it: with the cape for a master of its skill, the trimmed one if they have mastered another too. */
export const shopFor = (player: Player, key: string): Shop | null => {
    const sold = CAPE_SHOPS[key];
    if (!sold || !isMaster(player, sold.skill)) {
        return findShop(key);
    }
    return findShop(skillsMastered(player) > 1 ? sold.withTrimmed : sold.withCape);
};
