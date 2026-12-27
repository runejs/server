import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { rollBetween, streamOf } from '@engine/util/rng';
import { isNpc } from '@engine/world/actor/util';
import { schedule } from '@engine/world/task';
import { bursts, cocoonsNear } from './cocoons';

/**
 * The Kalphite Queen's young: a blow at her, in either form and whether it hurts or not, may set off the cocoons near her. One after another they
 * burst, and out of each comes a worker that fights whoever is there. 119 of them are recorded (OSRS 96, 1511, 1757, 3276): the tick after the blow
 * the first, eight ticks between them; the cocoon opens (1174) and is heard (556), the worker hatches (1188) on its very tile, is two tiles
 * before it a tick later, and the cocoon closes (1175) after four.
 *
 * Not taken from Lost City 377 (kalphite_queen.rs2): that all burst at once, and in her first form only below 175 hitpoints; 17 times recorded there
 * before she had lost 80.
 *
 * UNVERIFIED (SQ-15): one blow in twenty, which is Lost City's. Recorded are 77 of 1,866, one in 24.2; one in twenty would give 93, and 9 either way are
 * chance. Some thousands of blows more on record would settle it.
 */
const QUEENS = ['rs:kalphite_queen', 'rs:kalphite_queen:1160'];
const ONE_BLOW_IN = 20;
const BETWEEN = 8;
const roll = streamOf('kalphite-cocoons');

const setsOff: combatHitActionHandler = async ({ target, source, hit }) => {
    // Poison is nobody's blow
    const isBlow = source !== null && hit.kind !== 'poison';
    if (!isBlow || !isNpc(target) || !QUEENS.includes(target.key) || rollBetween(roll, 1, ONE_BLOW_IN) !== 1) {
        return;
    }
    const { instance } = target;
    const near = cocoonsNear(target.position);
    await schedule(1);
    for (const [place, cocoon] of near.entries()) {
        if (place > 0) {
            await schedule(BETWEEN);
        }
        void bursts(instance, cocoon);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:kalphite_cocoons',
    hooks: [{ type: 'combat_hit', targets: 'npc', npcs: QUEENS, handler: action => void setsOff(action) }],
};

export default plugin;
