import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import * as poisonedWeapons from '../../../data/config/poisoned-weapons.json';

/**
 * The Shaikahan: "The only way you can kill this monster is if you attack it with a KP poisoned spear" (tip.it, 12 October 2006). Whatever
 * else is thrown, cast or swung at it misses, and nothing is said of it (Lost City 289, pvm_attack_roll).
 */
const SHAIKAHAN = 'rs:the_shaikahan';
const KARAMBWAN_SPEARS = new Set(
    Object.values(poisonedWeapons.forms)
        .flat()
        .filter(form => form.endsWith('_kp'))
        .map(gameId),
);

/** At the damage too: a special or a bolt may strike home whatever the roll. */
const onlyKarambwan: combatModifierActionHandler = ({ attacker, defender, combatType, multipliers }) => {
    if (!isPlayer(attacker) || !isNpc(defender) || defender.key !== SHAIKAHAN) {
        return;
    }
    const spear = attacker.getEquippedItem('main_hand')?.itemId;
    if (combatType !== 'melee' || spear === undefined || !KARAMBWAN_SPEARS.has(spear)) {
        multipliers.push(0);
    }
};

export default {
    pluginId: 'rs:shaikahan',
    hooks: [{ type: 'combat_modifier', stages: ['accuracy', 'damage'], handler: onlyKarambwan }],
} satisfies ContentPlugin;
