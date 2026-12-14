import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { npcDetailsOf } from './core/npc-details';
import { wieldedWeapon } from './core/weapons';

/**
 * How much harder a demonbane weapon hits a demon: `scale(160, 100, maxhit)` in 2004scape's `player_melee.rs2`.
 */
export const DEMONBANE_MAX_HIT = 1.6;

/**
 * Silverlight against a demon: the melee maximum hit is three fifths higher.
 */
const demonbane: combatModifierActionHandler = action => {
    const { attacker, defender } = action;
    if (!isPlayer(attacker) || !isNpc(defender) || !npcDetailsOf(defender)?.combat?.demon) {
        return;
    }
    if (wieldedWeapon(attacker)?.equipmentData?.weaponInfo?.demonbane) {
        action.multipliers.push(DEMONBANE_MAX_HIT);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:combat_demonbane',
    hooks: [{ type: 'combat_modifier', stages: 'maxHit', combatTypes: 'melee', handler: demonbane }],
};

export default plugin;
