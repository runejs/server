import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { queueHit, showBlock } from '../core/hits';
import { footprintOf } from '../core/reach';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';

/**
 * Sweep: a swing a tenth harder than a plain one, for three tenths of the bar, and against anything larger
 * than a tile a second blow at three quarters of the accuracy. The multi-way sweep across neighbours is a 2018
 * addition and is not here.
 */
const SHOW: SpecialShow = { animation: 1203, graphic: 282, sound: 2533 };
const DAMAGE = 1.1;
const SECOND_BLOW_ACCURACY = 0.75;

const sweep = async (attacker: Player, target: Actor): Promise<void> => {
    showSpecial(attacker, target, SHOW);
    const roll = playerMeleeRoll(attacker);
    const harder = { ...roll, maxHit: Math.floor(roll.maxHit * DAMAGE) };
    queueHit(target, await resolveMelee(attacker, target, harder));
    if (footprintOf(target) > 1) {
        queueHit(
            target,
            await resolveMelee(attacker, target, { ...harder, attackRoll: Math.floor(harder.attackRoll * SECOND_BLOW_ACCURACY) }),
        );
    }
    showBlock(target);
};

registerSpecialAttack('rs:dragon_halberd', sweep);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_halberd',
    hooks: [],
};

export default plugin;
