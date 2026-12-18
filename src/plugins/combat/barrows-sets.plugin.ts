import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import { itemFamilies } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import { isPlayer } from '@engine/world/actor/util';
import { hitpointsOf } from './core/combat-state';
import { baseLevelOf } from './core/effects';

/**
 * The Barrows brothers' set effects, for a player wearing all four of a brother's pieces (helm, body, legs and
 * weapon), at any stage of wear but broken. 2004scape has no Barrows (they came in 2005), so the numbers are 2006's
 * guides', each said where it is set.
 */

export type Brother = 'dharok' | 'guthan' | 'verac' | 'torag' | 'karil' | 'ahrim';

// Each brother's pieces, by their degrading families (data/config/item-families.json)
const SETS: Record<Brother, string[]> = {
    dharok: ['rs:dharoks_helm', 'rs:dharoks_platebody', 'rs:dharoks_platelegs', 'rs:dharoks_axe:0'],
    guthan: ['rs:guthans_helm', 'rs:guthans_platebody', 'rs:guthans_chainskirt', 'rs:guthans_warspear'],
    verac: ['rs:veracs_helm', 'rs:veracs_brassard', 'rs:veracs_plateskirt', 'rs:veracs_flail'],
    torag: ['rs:torags_helm', 'rs:torags_platebody', 'rs:torags_platelegs', 'rs:torags_hammers'],
    karil: ['rs:karils_coif', 'rs:karils_leathertop', 'rs:karils_leatherskirt', 'rs:karils_crossbow'],
    ahrim: ['rs:ahrims_hood', 'rs:ahrims_robetop', 'rs:ahrims_robeskirt', 'rs:ahrims_staff'],
};

/**
 * Whether a player wears all four of a brother's pieces, none of them broken.
 */
export const wearsSet = (actor: Actor, brother: Brother): boolean => {
    if (!isPlayer(actor)) {
        return false;
    }
    const worn = new Set(
        actor.equipment.items.flatMap(item =>
            item && !itemFamilies.isBroken(item.itemId) ? [itemFamilies.familyOf(item.itemId)?.key ?? ''] : [],
        ),
    );
    return SETS[brother].every(key => worn.has(key));
};

/**
 * Dharok's: the lower the wearer's hitpoints, the harder they hit in melee, their maximum raised by the share of
 * their hitpoints lost times the share of a hundred their hitpoints level is (at 99, nearly doubled near death).
 */
export const dharokMultiplier = (hitpointsLevel: number, hitpoints: number): number => {
    const lost = Math.max(0, hitpointsLevel - hitpoints);
    return 1 + (lost / 100) * (hitpointsLevel / 100);
};

const dharok: combatModifierActionHandler = action => {
    const { attacker } = action;
    if (!wearsSet(attacker, 'dharok')) {
        return;
    }
    action.multipliers.push(dharokMultiplier(baseLevelOf(attacker, 'hitpoints'), hitpointsOf(attacker)));
};

const plugin: ContentPlugin = {
    pluginId: 'rs:barrows_sets',
    hooks: [{ type: 'combat_modifier', stages: 'maxHit', combatTypes: 'melee', handler: dharok }],
};

export default plugin;
