import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';

/**
 * Sever: for 55% of the bar, a blow a quarter more accurate. Its hold on a struck player's protection prayers
 * matters only between players and is not built.
 */
/** Its sound is Jagex's by name (`sever`) and 2009scape's. */
const SHOW: SpecialShow = { animation: 1872, graphic: 347, sound: 2540 };
const ACCURACY = 1.25;

const sever = async (attacker: Player, target: Actor): Promise<void> => {
    showSpecial(attacker, target, SHOW);
    const roll = playerMeleeRoll(attacker);
    queueHit(target, await resolveMelee(attacker, target, { ...roll, attackRoll: Math.floor(roll.attackRoll * ACCURACY) }));
    showBlock(target);
};

registerSpecialAttack('rs:dragon_scimitar', sever);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_scimitar',
    hooks: [],
};

export default plugin;
