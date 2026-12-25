import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { inMultiwayArea } from '../core/areas';
import { bystanders } from '../core/bystanders';
import { queueHit, showBlock } from '../core/hits';
import { strikeFirst } from '../core/pvp-terms';
import { withinMeleeReach } from '../core/reach';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';

/**
 * Powerstab: for 60% of the bar, a spin that strikes the target and, in a multi-way area, up to thirteen more
 * creatures within reach, each with an ordinary roll. The dragon 2h sword came on 20 February 2006.
 */
/**
 * UNVERIFIED (CB-32): its sound, `dragon_axe_thunder` to Jagex, which is 2009scape's choice; no recording has the special and Lost City
 * has none of it. A film of it with sound, or a recording, would settle it.
 */
// UNVERIFIED (MT-64), heard in no recording and on no film: dragon_axe_thunder by Lost City 377 alone.
const SHOW: SpecialShow = { animation: 3157, graphic: 559, height: 0, sound: 2530 };
const MAX_TARGETS = 14;

const sweptUp = (attacker: Player, target: Actor): Actor[] => {
    if (!inMultiwayArea(attacker.position)) {
        return [];
    }
    return bystanders(attacker, target, attacker.position, 3, 'melee')
        .filter(other => withinMeleeReach(attacker, other))
        .slice(0, MAX_TARGETS - 1);
};

const powerstab = async (attacker: Player, target: Actor): Promise<void> => {
    showSpecial(attacker, target, SHOW);
    for (const struck of [target, ...sweptUp(attacker, target)]) {
        if (struck !== target && isPlayer(struck)) {
            strikeFirst(attacker, struck, 'melee');
        }
        queueHit(struck, await resolveMelee(attacker, struck, playerMeleeRoll(attacker)));
        showBlock(struck);
    }
};

registerSpecialAttack('rs:dragon_2h_sword', powerstab);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_2h_sword',
    hooks: [],
};

export default plugin;
