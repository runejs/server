import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';

// UNVERIFIED (MT-64), heard in no recording and on no film: cleave by Lost City 377 alone.
/**
 * Cleave: one blow a quarter harder than a plain one, for a quarter of the bar. The special of June 2004,
 * unchanged since.
 */
const SHOW: SpecialShow = { animation: 1058, graphic: 248, sound: 2529 };
const DAMAGE = 1.25;

const cleave = async (attacker: Player, target: Actor): Promise<void> => {
    showSpecial(attacker, target, SHOW);
    const roll = playerMeleeRoll(attacker);
    queueHit(target, await resolveMelee(attacker, target, { ...roll, maxHit: Math.floor(roll.maxHit * DAMAGE) }));
    showBlock(target);
};

registerSpecialAttack('rs:dragon_longsword', cleave);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_longsword',
    hooks: [],
};

export default plugin;
