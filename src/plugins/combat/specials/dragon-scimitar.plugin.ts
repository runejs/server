import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { registerSpecialAttack } from '../core/specials';

/**
 * Sever: for 55% of the bar, a blow a quarter more accurate. Its hold on a struck player's protection prayers
 * matters only between players and is not built (COMBAT-GAPS.md).
 */
const ANIMATION = 1872;
const GRAPHIC = 347;
const GRAPHIC_HEIGHT = 100;
const ACCURACY = 1.25;
const NPC_BLOCK_DELAY = 20;

const sever = async (attacker: Player, target: Actor): Promise<void> => {
    attacker.playAnimation(ANIMATION);
    attacker.playGraphics({ id: GRAPHIC, delay: 0, height: GRAPHIC_HEIGHT });
    const roll = playerMeleeRoll(attacker);
    queueHit(target, await resolveMelee(attacker, target, { ...roll, attackRoll: Math.floor(roll.attackRoll * ACCURACY) }));
    showBlock(target, NPC_BLOCK_DELAY);
};

registerSpecialAttack('rs:dragon_scimitar', sever);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_scimitar',
    hooks: [],
};

export default plugin;
