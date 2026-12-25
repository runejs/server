import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';

// UNVERIFIED (MT-64), heard in no recording and on no film: shatter by Lost City 377 alone.
/**
 * Shatter: for a quarter of the bar, a blow half again as hard.
 *
 * UNVERIFIED (CB-40): that it is as accurate as a plain blow. Jagex's manual of 2 November 2006 (article 1950) says "much more powerful,
 * but it also has a reduced chance to hit", as does the RuneScape wiki of 19 November 2006, and neither says by how much. OSRS and Lost
 * City 377 have it a quarter more accurate. A number in any page of 2005 to 2007 would settle it.
 */
const SHOW: SpecialShow = { animation: 1060, graphic: 251, sound: 2541 };
const DAMAGE = 1.5;

const shatter = async (attacker: Player, target: Actor): Promise<void> => {
    showSpecial(attacker, target, SHOW);
    const roll = playerMeleeRoll(attacker);
    const swing = { ...roll, maxHit: Math.floor(roll.maxHit * DAMAGE) };
    queueHit(target, await resolveMelee(attacker, target, swing));
    showBlock(target);
};

registerSpecialAttack('rs:dragon_mace', shatter);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_mace',
    hooks: [],
};

export default plugin;
