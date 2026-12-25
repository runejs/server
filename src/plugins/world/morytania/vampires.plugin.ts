import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { isPlayer } from '@engine/world/actor/util';
import { hitpointsOf, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { drainStat } from '@plugins/combat/core/effects';
import { queueHit, showBlock } from '@plugins/combat/core/hits';
import { npcMeleeRoll, resolveMelee } from '@plugins/combat/core/rolls';
import { playFightSound } from '@plugins/combat/core/sounds';

/**
 * The vampires of the Haunted Woods and the Abandoned Mine bite now and then instead of clawing: "they will occasionally bite players'
 * necks, which can sometimes drain combat stats" (the RuneScape wiki, 4 April 2008), "and the Vampire will recover a small amount of
 * hitpoints" (23 November 2008); the stat is Strength, by one (its page today). The sequence is vamp_bite to Jagex, and in the 435 cache
 * beside vamp_claw. Recorded in OSRS: 11 of the 70 attacks they made on a player, with a sound of its own, and none of the 450 they made
 * on other monsters; a bite that did no damage took no Strength (11 of 11).
 *
 * UNVERIFIED (CB-50): how much it gives him: as much as it takes. No recording has a bite that did damage, and no page a number. A film or
 * a recording of one would settle it.
 */
const VAMPIRES = ['rs:vampire:1220', 'rs:vampire:1223'];
const BITE = { animation: 1263, sound: 886, chance: 1 / 6, strength: 1 };

const bites: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (!isPlayer(target) || random() >= BITE.chance) {
        return;
    }
    replace(async () => {
        npc.playAnimation(BITE.animation);
        playFightSound([target], BITE.sound);
        const hit = await resolveMelee(npc, target, npcMeleeRoll(npc));
        queueHit(target, hit);
        showBlock(target);
        if (hit.damage > 0) {
            drainStat(target, 'strength', BITE.strength, 0);
            setHitpoints(npc, Math.min(maxHitpointsOf(npc), hitpointsOf(npc) + hit.damage));
        }
    });
};

export default {
    pluginId: 'rs:vampires',
    hooks: [{ type: 'npc_attack', npcs: VAMPIRES, handler: bites }],
} satisfies ContentPlugin;
