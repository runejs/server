import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { drainCurrentStat } from '../core/effects';
import { registerSpecialAttack } from '../core/specials';
import { shoot } from '../core/strategies/ranged';

/**
 * Soulshot, the Seercull's special (the bow came on 7 November 2005): the whole bar for one arrow that, landing,
 * lowers the target's Magic by the damage it dealt. The graphics are OSRS's, which 2004scape predates.
 */
const LAUNCH_GRAPHIC = 472;
const TRAVEL_GRAPHIC = 473;
// UNVERIFIED (MT-64), heard in no recording and on no film: soulshot by Jagex's name for the sound alone.
/** Jagex's by name (`soulshot`) and 2009scape's. */
const SOUND = 2546;

const soulshot = async (attacker: Player, target: Actor): Promise<void> => {
    await shoot(attacker, target, {
        launchGraphic: LAUNCH_GRAPHIC,
        travelGraphic: TRAVEL_GRAPHIC,
        sound: SOUND,
        onLanded: damage => {
            if (damage > 0) {
                drainCurrentStat(target, 'magic', damage, 0);
            }
        },
    });
};

registerSpecialAttack('rs:seercull', soulshot);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_seercull',
    hooks: [],
};

export default plugin;
