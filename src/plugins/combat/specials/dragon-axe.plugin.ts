import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { drainCurrentStat } from '../core/effects';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';

/**
 * Clobber: for the whole bar, a plain blow that lowers the target's Defence and Magic by the damage it dealt. OSRS changed it on 27
 * March 2014 and kept its looks and its sound, recorded there 26 times.
 *
 * UNVERIFIED (CB-33): by how much it lowers them. The damage dealt is the RuneScape wiki's of 30 May 2008, and of 31 May 2010 (a
 * tenth of it, as hits had just been made ten times as big), and 2009scape's; the OSRS wiki's "10%" copies the latter. The cost is
 * those wikis' of 2010 and 2014. A film of 2006-07 with the bar and a stat to be seen would settle both.
 */
const SHOW: SpecialShow = { animation: 2876, graphic: 479, sound: 2531 };

const clobber = async (attacker: Player, target: Actor): Promise<void> => {
    showSpecial(attacker, target, SHOW);
    const hit = await resolveMelee(attacker, target, playerMeleeRoll(attacker));
    hit.landed = () => {
        if (hit.damage > 0) {
            drainCurrentStat(target, 'defence', hit.damage, 0);
            drainCurrentStat(target, 'magic', hit.damage, 0);
        }
    };
    queueHit(target, hit);
    showBlock(target);
};

registerSpecialAttack('rs:dragon_axe', clobber);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_axe',
    hooks: [],
};

export default plugin;
