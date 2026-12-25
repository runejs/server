import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { combatStateOf } from '../core/combat-state';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';

// UNVERIFIED (MT-64), heard in no recording and on no film: impale by Lost City 377 alone.
/** Impale: for a quarter of the bar, a blow a tenth harder, and the next one a tick later (Lost City 377, pvm_rune_claws.rs2). */
const SHOW: SpecialShow = { animation: 923, graphic: 274, sound: 2534 };
const DAMAGE = 1.1;

const impale = async (attacker: Player, target: Actor): Promise<void> => {
    showSpecial(attacker, target, SHOW);
    combatStateOf(attacker).nextAttackTick++;
    const roll = playerMeleeRoll(attacker);
    queueHit(target, await resolveMelee(attacker, target, { ...roll, maxHit: Math.floor(roll.maxHit * DAMAGE) }));
    showBlock(target);
};

registerSpecialAttack('rs:rune_claws', impale);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_rune_claws',
    hooks: [],
};

export default plugin;
