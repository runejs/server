import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { registerSpecialAttack } from '../core/specials';

/**
 * Cleave: one blow a quarter harder than a plain one, for a quarter of the bar. The special of June 2004,
 * unchanged since.
 */
const ANIMATION = 1058;
const GRAPHIC = 248;
const GRAPHIC_HEIGHT = 96;
const DAMAGE = 1.25;
const NPC_BLOCK_DELAY = 20;

const cleave = async (attacker: Player, target: Actor): Promise<void> => {
    attacker.playAnimation(ANIMATION);
    attacker.playGraphics({ id: GRAPHIC, delay: 0, height: GRAPHIC_HEIGHT });
    const roll = playerMeleeRoll(attacker);
    queueHit(target, await resolveMelee(attacker, target, { ...roll, maxHit: Math.floor(roll.maxHit * DAMAGE) }));
    showBlock(target, NPC_BLOCK_DELAY);
};

registerSpecialAttack('rs:dragon_longsword', cleave);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_longsword',
    hooks: [],
};

export default plugin;
