import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';

/**
 * Quick Smash: for half the bar an ordinary blow, made at once, "even if they just attacked" (the RuneScape wiki, 1 January 2007; "an
 * extra attack taken instantly", Jagex's manual, article 1950, 2 November 2006). The next swing comes a whole swing after it.
 */
/**
 * Its `quicksmash` is recorded (OSRS 3142, t10348). A player it strikes hears the longsword's `cleave` (Lost City 377, pvp_granite_maul.rs2).
 * UNVERIFIED (MT-64): that `cleave`, heard in no recording and on no film.
 */
const SHOW: SpecialShow = { animation: 1667, graphic: 340, sound: 2715, targetHears: 2529 };

const quickSmash = async (attacker: Player, target: Actor): Promise<void> => {
    showSpecial(attacker, target, SHOW);
    queueHit(target, await resolveMelee(attacker, target, playerMeleeRoll(attacker)));
    showBlock(target);
};

registerSpecialAttack('rs:granite_maul', quickSmash, { betweenSwings: true });

const plugin: ContentPlugin = {
    pluginId: 'rs:special_granite_maul',
    hooks: [],
};

export default plugin;
