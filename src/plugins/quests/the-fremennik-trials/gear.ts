import type { EquipRule } from '@engine/world/actor/player/equip-rules';
import { isFremennik } from './stages';

/** Lost City 377's levelrequire_viking_quest, which the four helms of Skulgrimen's shop ask of a player before they are worn; its lines too. */
export const HELMS = new Set(['rs:archer_helm', 'rs:berserker_helm', 'rs:warrior_helm', 'rs:farseer_helm']);
const FIRST = 'You need to complete The Fremennik Trials first.';
export const NOT_THE_HELM = ['Only Fremenniks are worthy of wearing this helm.', FIRST];
/**
 * "Aside from the gloves and boots, you will find you must have completed the Fremennik Trials quest to be able to wear Rockshell armour", and
 * the same of Skeletal armour: Jagex's manual of 2 November 2006 (articles 2152 and 1942).
 *
 * UNVERIFIED (FT-43): that Spined armour asks it too, of which the manual (1972) says nothing, and Old School's wiki does; and what is said to one
 * who tries any of the nine, for which stands what Lost City has for the gear of other quests. A film of somebody refused would settle it.
 */
export const ARMOUR = new Set([
    'rs:rock_shell_helm',
    'rs:rock_shell_plate',
    'rs:rock_shell_legs',
    'rs:skeletal_helm',
    'rs:skeletal_top',
    'rs:skeletal_bottoms',
    'rs:spined_helm',
    'rs:spined_body',
    'rs:spined_chaps',
]);
export const NOT_THE_ARMOUR = ['You have not earned the right to wear this yet.', FIRST];

/** The gear of the tribe, for its own alone. Taking it off is never refused. */
export const tribesGear: EquipRule = (player, { key }) => {
    const refusal = HELMS.has(key) ? NOT_THE_HELM : ARMOUR.has(key) ? NOT_THE_ARMOUR : undefined;
    return refusal && !isFremennik(player) ? refusal : undefined;
};
