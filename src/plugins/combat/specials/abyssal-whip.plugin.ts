import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { registerSpecialAttack } from '../core/specials';

/**
 * Energy Drain: a lash a quarter more accurate than a plain one, for half the bar. Since 22 June 2005 it also
 * drains run energy from a player it hits (the release version gave a boost instead); the engine has no run
 * energy yet, so that part waits for it.
 */
const ANIMATION = 1658;
const GRAPHIC = 341;
const GRAPHIC_HEIGHT = 96;
const ACCURACY = 1.25;
const NPC_BLOCK_DELAY = 20;

const energyDrain = async (attacker: Player, target: Actor): Promise<void> => {
    attacker.playAnimation(ANIMATION);
    attacker.playGraphics({ id: GRAPHIC, delay: 0, height: GRAPHIC_HEIGHT });
    const roll = playerMeleeRoll(attacker);
    queueHit(target, await resolveMelee(attacker, target, { ...roll, attackRoll: Math.floor(roll.attackRoll * ACCURACY) }));
    showBlock(target, NPC_BLOCK_DELAY);
};

registerSpecialAttack('rs:abyssal_whip', energyDrain);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_abyssal_whip',
    hooks: [],
};

export default plugin;
