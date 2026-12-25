import type { EquipRule } from '@engine/world/actor/player/equip-rules';
import { QUEST_ID } from './stages';

/**
 * The armour of heroes: Lost City 377's levelrequire_dragon_slayer_quest, which the rune platebodies (plain, trimmed,
 * gold-trimmed and the three gods') and the green dragonhide body ask of a player before they are worn. Taking one off
 * is never refused.
 *
 * UNVERIFIED (QE-1): the gilded platebody and the trimmed green bodies. The OSRS wiki asks the quest for them today; Jagex's manual of
 * 2 November 2006 (articles 1745 and 1972) names the plain ones alone. A film of 2006-07 of somebody refused one would settle it.
 */
export const HEROES_ARMOUR = new Set([
    'rs:rune_platebody',
    'rs:rune_platebody_t',
    'rs:rune_platebody_g',
    'rs:zamorak_platebody',
    'rs:saradomin_platebody',
    'rs:guthix_platebody',
    'rs:gilded_platebody',
    'rs:green_d_hide_body',
    'rs:d_hide_body_g',
    'rs:d_hide_body_t',
]);

export const REFUSAL = ['You have not earned the right to wear this yet.', 'You need to complete the Dragon Slayer quest first.'];

export const heroesArmourRule: EquipRule = (player, item) =>
    HEROES_ARMOUR.has(item.key) && !player.hasQuestRequirement(QUEST_ID) ? REFUSAL : undefined;
