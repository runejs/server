import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { registerSpecialAttack } from '../core/specials';

/**
 * Shatter: for a quarter of the bar, a blow a quarter more accurate and half again as hard.
 */
const ANIMATION = 1060;
const GRAPHIC = 251;
const GRAPHIC_HEIGHT = 100;
const ACCURACY = 1.25;
const DAMAGE = 1.5;
const NPC_BLOCK_DELAY = 20;

const shatter = async (attacker: Player, target: Actor): Promise<void> => {
    attacker.playAnimation(ANIMATION);
    attacker.playGraphics({ id: GRAPHIC, delay: 0, height: GRAPHIC_HEIGHT });
    const roll = playerMeleeRoll(attacker);
    const swing = { ...roll, attackRoll: Math.floor(roll.attackRoll * ACCURACY), maxHit: Math.floor(roll.maxHit * DAMAGE) };
    queueHit(target, await resolveMelee(attacker, target, swing));
    showBlock(target, NPC_BLOCK_DELAY);
};

registerSpecialAttack('rs:dragon_mace', shatter);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_mace',
    hooks: [],
};

export default plugin;
