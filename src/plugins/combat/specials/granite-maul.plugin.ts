import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';

/**
 * Quick Smash: an ordinary blow for half the bar, whose worth is that the game lets it land between swings.
 * Here it takes the swing it is armed for.
 */
/** A player it strikes hears the longsword's `cleave` (Lost City 377, pvp_granite_maul.rs2). */
const SHOW: SpecialShow = { animation: 1667, graphic: 340, sound: 2715, targetHears: 2529 };

const quickSmash = async (attacker: Player, target: Actor): Promise<void> => {
    showSpecial(attacker, target, SHOW);
    queueHit(target, await resolveMelee(attacker, target, playerMeleeRoll(attacker)));
    showBlock(target);
};

registerSpecialAttack('rs:granite_maul', quickSmash);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_granite_maul',
    hooks: [],
};

export default plugin;
