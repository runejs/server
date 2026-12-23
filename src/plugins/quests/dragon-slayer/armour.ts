import type { EquipRule } from '@engine/world/actor/player/equip-rules';
import { QUEST_ID } from './stages';

/**
 * The armour of heroes: Lost City 377's levelrequire_dragon_slayer_quest, which the rune platebodies (plain, trimmed,
 * gold-trimmed and the three gods') and the green dragonhide body ask of a player before they are worn. Taking one off
 * is never refused. The god platebodies' configs name the quest themselves, and refuse in the config's own words;
 * this rule leaves those to them rather than refusing twice.
 */
export const HEROES_ARMOUR = new Set([
    'rs:rune_platebody',
    'rs:rune_platebody_t',
    'rs:rune_platebody_g',
    'rs:zamorak_platebody',
    'rs:saradomin_platebody',
    'rs:guthix_platebody',
    'rs:green_d_hide_body',
]);

export const REFUSAL = ['You have not earned the right to wear this yet.', 'You need to complete the Dragon Slayer quest first.'];

export const heroesArmourRule: EquipRule = (player, item) => {
    if (!HEROES_ARMOUR.has(item.key) || item.equipmentData?.requirements?.quests?.[QUEST_ID] !== undefined) {
        return undefined;
    }
    return player.hasQuestRequirement(QUEST_ID) ? undefined : REFUSAL;
};
