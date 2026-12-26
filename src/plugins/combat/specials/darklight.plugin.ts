import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc } from '@engine/world/actor/util';
import { drainStat } from '../core/effects';
import { queueHit, showBlock } from '../core/hits';
import { npcDetailsOf } from '../core/npc-details';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';

/**
 * Weaken: for half the bar, a plain blow against the target's stab defence that, if it lands, lowers its Attack, Strength and Defence
 * by one and a twentieth of what they are in full, a demon's by a tenth, however low they are already (the RuneScape wiki, 8 February
 * 2008, has the shares; the OSRS wiki the rest, from Jagex's Mod Ash). Its looks and sound are recorded (OSRS 3333).
 *
 * UNVERIFIED (CB-86): the looks and the sound, recorded after June 2025 alone (3333, revision 235). A film of 2005 to 2007 of the special
 * would settle them.
 */
const SHOW: SpecialShow = { animation: 2890, graphic: 483, height: 0, sound: 225 };
const LOWERED = ['attack', 'strength', 'defence'] as const;
const SHARE = { demon: 10, other: 5 };

const weaken = async (attacker: Player, target: Actor): Promise<void> => {
    showSpecial(attacker, target, SHOW);
    const hit = await resolveMelee(attacker, target, { ...playerMeleeRoll(attacker), attackType: 'stab' });
    if (hit.accurate) {
        const demon = isNpc(target) && npcDetailsOf(target)?.combat?.demon === true;
        hit.landed = () => LOWERED.forEach(skill => drainStat(target, skill, 1, demon ? SHARE.demon : SHARE.other));
    }
    queueHit(target, hit);
    showBlock(target);
};

registerSpecialAttack('rs:darklight', weaken);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_darklight',
    hooks: [],
};

export default plugin;
