import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { healStat } from '@plugins/combat/core/effects';
import { playFightSound } from '@plugins/combat/core/sounds';

/**
 * The monks of the monastery and of Entrana: a monk "can also heal itself during battle" (tip.it, 12 October 2006).
 *
 * UNVERIFIED (CB-75): that he does so on one turn in four, for 2, is Lost City 377's (monk.rs2 and entrana_monk.rs2, seen in OSRS). A film of a fight would
 * settle it.
 */
const MONKS = ['rs:monk', 'rs:monk:803'];
const HEALS = { chance: 1 / 4, amount: 2, animation: 709, graphic: 84, height: 120, sound: 167 };

const healsHimself: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (random() >= HEALS.chance) {
        return;
    }
    replace(() => {
        npc.playAnimation(HEALS.animation);
        npc.playGraphics({ id: HEALS.graphic, height: HEALS.height });
        playFightSound([target], HEALS.sound);
        healStat(npc, 'hitpoints', HEALS.amount, 0);
    });
};

export default {
    pluginId: 'rs:monks_heal',
    hooks: [{ type: 'npc_attack', npcs: MONKS, handler: healsHimself }],
} satisfies ContentPlugin;
