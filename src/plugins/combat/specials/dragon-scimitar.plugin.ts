import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';
import { injure } from '../prayer/prayers';

/**
 * Sever: for 55% of the bar, a blow a quarter more accurate, and a player it reaches can use no protection prayer for five seconds, eight
 * ticks (the RuneScape wiki, 26 February 2008; the OSRS wiki). Its looks and sound are recorded, of a monster's (OSRS 1695).
 *
 * UNVERIFIED (CB-35): that what the player is told (`injure`) is the scimitar's: it is recorded of bosses, and on film in 2006 in Castle
 * Wars with no weapon to be seen. A film or recording of the special on a praying player would settle it.
 */
const SHOW: SpecialShow = { animation: 1872, graphic: 347, sound: 2540 };
const ACCURACY = 1.25;
const INJURY_TICKS = 8;

const sever = async (attacker: Player, target: Actor): Promise<void> => {
    showSpecial(attacker, target, SHOW);
    const roll = playerMeleeRoll(attacker);
    const hit = await resolveMelee(attacker, target, { ...roll, attackRoll: Math.floor(roll.attackRoll * ACCURACY) });
    if (hit.accurate && isPlayer(target)) {
        hit.landed = () => injure(target, INJURY_TICKS);
    }
    queueHit(target, hit);
    showBlock(target);
};

registerSpecialAttack('rs:dragon_scimitar', sever);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_scimitar',
    hooks: [],
};

export default plugin;
