import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';

/**
 * Shatter: for a quarter of the bar, a blow a quarter more accurate and half again as hard.
 */
const SHOW: SpecialShow = { animation: 1060, graphic: 251, sound: 2541 };
const ACCURACY = 1.25;
const DAMAGE = 1.5;

const shatter = async (attacker: Player, target: Actor): Promise<void> => {
    showSpecial(attacker, target, SHOW);
    const roll = playerMeleeRoll(attacker);
    const swing = { ...roll, attackRoll: Math.floor(roll.attackRoll * ACCURACY), maxHit: Math.floor(roll.maxHit * DAMAGE) };
    queueHit(target, await resolveMelee(attacker, target, swing));
    showBlock(target);
};

registerSpecialAttack('rs:dragon_mace', shatter);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_mace',
    hooks: [],
};

export default plugin;
