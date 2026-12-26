import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { npcDetailsOf } from './core/npc-details';

const SALVE_AMULET = 'rs:salve_amulet';

/**
 * "Increases the wearer's strength and accuracy by 15% when fighting the undead": Jagex's examine text of the amulet, and tip.it's of
 * July 2006. (Lost City has 7/6, with a note that it is a guess.) Strength is the blow's, so neither bow nor spell gains by it.
 */
export const SALVE_BONUS = 1.15;

const baneOfTheUndead: combatModifierActionHandler = ({ attacker, defender, multipliers }) => {
    if (isPlayer(attacker) && isNpc(defender) && npcDetailsOf(defender)?.combat?.undead && attacker.isItemEquipped(SALVE_AMULET)) {
        multipliers.push(SALVE_BONUS);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:salve_amulet',
    hooks: [{ type: 'combat_modifier', stages: ['accuracy', 'maxHit'], combatTypes: 'melee', handler: baneOfTheUndead }],
};

export default plugin;
