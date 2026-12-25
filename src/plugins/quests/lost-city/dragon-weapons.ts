import type { EquipRule } from '@engine/world/actor/player/equip-rules';
import { QUEST_ID } from './stages';

/**
 * The weapons of Zanaris' market: Lost City 377's levelrequire_zanaris_quest, which the dragon dagger, poisoned or not, and the dragon
 * longsword ask of a player before they are wielded. Taking one off is never refused.
 *
 * UNVERIFIED (CQ-85): the second line's words, which Lost City itself marks as unconfirmed. A film of somebody refused would settle it.
 */
export const DRAGON_WEAPONS = new Set([
    'rs:dragon_dagger',
    'rs:dragon_dagger:p',
    'rs:dragon_dagger:p+',
    'rs:dragon_dagger:p++',
    'rs:dragon_longsword',
]);
export const REFUSAL = ['You have not earned the right to wear this yet.', 'You need to complete the Lost City of Zanaris Quest.'];

export const dragonWeaponsRule: EquipRule = (player, item) =>
    DRAGON_WEAPONS.has(item.key) && !player.hasQuestRequirement(QUEST_ID) ? REFUSAL : undefined;
