import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import { FULL_RUN_ENERGY, type Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { registerSpecialAttack } from '../core/specials';

/**
 * Energy Drain: a lash a quarter more accurate than a plain one, for half the bar. Since 22 June 2005 a lash
 * that lands on a player also takes a tenth of their run energy and gives it to the wielder (the release
 * version gave the wielder a boost instead).
 */
const ANIMATION = 1658;
const GRAPHIC = 341;
const GRAPHIC_HEIGHT = 96;
const ACCURACY = 1.25;
const NPC_BLOCK_DELAY = 20;
const RUN_ENERGY_DRAINED = FULL_RUN_ENERGY / 10;

const energyDrain = async (attacker: Player, target: Actor): Promise<void> => {
    attacker.playAnimation(ANIMATION);
    attacker.playGraphics({ id: GRAPHIC, delay: 0, height: GRAPHIC_HEIGHT });
    const roll = playerMeleeRoll(attacker);
    const hit = await resolveMelee(attacker, target, { ...roll, attackRoll: Math.floor(roll.attackRoll * ACCURACY) });
    if (hit.accurate && isPlayer(target)) {
        hit.landed = () => {
            const drained = target.drainRunEnergy(RUN_ENERGY_DRAINED);
            attacker.setRunEnergy(attacker.runEnergy + drained);
        };
    }
    queueHit(target, hit);
    showBlock(target, NPC_BLOCK_DELAY);
};

registerSpecialAttack('rs:abyssal_whip', energyDrain);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_abyssal_whip',
    hooks: [],
};

export default plugin;
