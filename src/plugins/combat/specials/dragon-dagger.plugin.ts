import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { registerSpecialAttack } from '../core/specials';

/**
 * Puncture: two stabs in one swing, each fifteen percent more accurate and fifteen percent harder than a plain
 * one, for a quarter of the bar.
 */
const ANIMATION = 1062;
const GRAPHIC = 252;
const GRAPHIC_HEIGHT = 96;
const ACCURACY = 1.15;
const DAMAGE = 1.15;
const NPC_BLOCK_DELAY = 20;

const puncture = async (attacker: Player, target: Actor): Promise<void> => {
    attacker.playAnimation(ANIMATION);
    attacker.playGraphics({ id: GRAPHIC, delay: 0, height: GRAPHIC_HEIGHT });
    const roll = playerMeleeRoll(attacker);
    const boosted = { ...roll, attackRoll: Math.floor(roll.attackRoll * ACCURACY), maxHit: Math.floor(roll.maxHit * DAMAGE) };
    for (let stab = 0; stab < 2; stab++) {
        queueHit(target, await resolveMelee(attacker, target, boosted));
    }
    showBlock(target, NPC_BLOCK_DELAY);
};

registerSpecialAttack('rs:dragon_dagger', puncture);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_dagger',
    hooks: [],
};

export default plugin;
