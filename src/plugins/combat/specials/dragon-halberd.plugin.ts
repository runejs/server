import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { queueHit, showBlock } from '../core/hits';
import { footprintOf } from '../core/reach';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { registerSpecialAttack } from '../core/specials';

/**
 * Sweep: a swing a tenth harder than a plain one, for three tenths of the bar, and against anything larger
 * than a tile a second blow at three quarters of the accuracy. The multi-way sweep across neighbours is a 2018
 * addition and is not here.
 */
const ANIMATION = 1203;
const GRAPHIC = 282;
const GRAPHIC_HEIGHT = 96;
const DAMAGE = 1.1;
const SECOND_BLOW_ACCURACY = 0.75;
const NPC_BLOCK_DELAY = 20;

const sweep = async (attacker: Player, target: Actor): Promise<void> => {
    attacker.playAnimation(ANIMATION);
    attacker.playGraphics({ id: GRAPHIC, delay: 0, height: GRAPHIC_HEIGHT });
    const roll = playerMeleeRoll(attacker);
    const harder = { ...roll, maxHit: Math.floor(roll.maxHit * DAMAGE) };
    queueHit(target, await resolveMelee(attacker, target, harder));
    if (footprintOf(target) > 1) {
        queueHit(
            target,
            await resolveMelee(attacker, target, { ...harder, attackRoll: Math.floor(harder.attackRoll * SECOND_BLOW_ACCURACY) }),
        );
    }
    showBlock(target, NPC_BLOCK_DELAY);
};

registerSpecialAttack('rs:dragon_halberd', sweep);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_halberd',
    hooks: [],
};

export default plugin;
