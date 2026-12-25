import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import { FULL_RUN_ENERGY, type Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';

/**
 * Energy Drain: a lash a quarter more accurate than a plain one, for half the bar. Since 22 June 2005 a lash
 * that lands on a player also takes a tenth of their run energy and gives it to the wielder (the release
 * version gave the wielder a boost instead).
 */
// UNVERIFIED (MT-64), heard in no recording and on no film: cleave, energydrain by Lost City 377 alone.
/** Its graphic is on whom it strikes, as recorded; a player struck hears `cleave` (Lost City 377, pvp_abyssal_whip.rs2). */
const SHOW: SpecialShow = { animation: 1658, graphic: 341, onTarget: true, sound: 2713, targetHears: 2529 };
const ACCURACY = 1.25;
const RUN_ENERGY_DRAINED = FULL_RUN_ENERGY / 10;

const energyDrain = async (attacker: Player, target: Actor): Promise<void> => {
    showSpecial(attacker, target, SHOW);
    const roll = playerMeleeRoll(attacker);
    const hit = await resolveMelee(attacker, target, { ...roll, attackRoll: Math.floor(roll.attackRoll * ACCURACY) });
    if (hit.accurate && isPlayer(target)) {
        hit.landed = () => {
            const drained = target.drainRunEnergy(RUN_ENERGY_DRAINED);
            attacker.setRunEnergy(attacker.runEnergy + drained);
            // Lost City 377's (pvp_abyssal_whip.rs2)
            target.sendMessage('You feel drained!');
        };
    }
    queueHit(target, hit);
    showBlock(target);
};

registerSpecialAttack('rs:abyssal_whip', energyDrain);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_abyssal_whip',
    hooks: [],
};

export default plugin;
