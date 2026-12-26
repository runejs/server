import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { BARBARIANS } from './barbarian-village/barbarians';

/**
 * What some shout as they fight.
 *
 * Barbarians: one swing in four, 8 of 36 on a film of 16 December 2006 (RdilejVd-cQ, as Lost City 377 counted it). Today every swing has
 * it (OSRS, 71 of 71), always in the swing's own tick.
 *
 * UNVERIFIED (SQ-11): the troll throwers' rhythm (Lost City 377 counted 7 in 244 ticks; eight of eleven recorded are between throws), Salarin
 * the Twisted's one blow in six that does nothing, and that the Bandit Camp's guards say theirs as they set upon somebody, Lost
 * City's alone. Films of each would settle them.
 */
const oneIn = (chances: number): boolean => randomBetween(1, chances) === 1;

const WAR_CRY = 'YYEEEEEAAARRRRGGHHHH!!!';
const barbarianSwings: npcAttackActionHandler = ({ npc }) => {
    if (oneIn(4)) {
        npc.say(WAR_CRY);
    }
};

const TROLL_THROWERS = ['rs:thrower_troll', ...[1102, 1103, 1104, 1105, 1130, 1131, 1132, 1133, 1134].map(id => `rs:thrower_troll:${id}`)];
const grumbling = new WeakSet<Npc>();

/** A troll grumbles for as long as it has somebody to throw at, whether it throws just then or not. */
const trollThrows: npcAttackActionHandler = ({ npc }) => {
    if (grumbling.has(npc)) {
        return;
    }
    grumbling.add(npc);
    void grumbles(npc).finally(() => grumbling.delete(npc));
};

const grumbles = async (npc: Npc): Promise<void> => {
    try {
        while (combatStateOf(npc).target && !isDying(npc)) {
            if (oneIn(35)) {
                npc.say('Urg!');
            }
            await npc.tickQueue.requestTicks({ ticks: 1 });
        }
    } catch {
        // It is gone
    }
};

const GUARD_BANDIT = 'rs:guard_bandit';
const FRESH_FIGHT_TICKS = 8;
const lastSwing = new WeakMap<Npc, number>();
const guardSwings: npcAttackActionHandler = ({ npc }) => {
    const now = npc.tickQueue.currentTick;
    if (now - (lastSwing.get(npc) ?? Number.NEGATIVE_INFINITY) > FRESH_FIGHT_TICKS) {
        npc.say('You shall not pass!');
    }
    lastSwing.set(npc, now);
};

const SALARIN = 'rs:salarin_the_twisted';
const salarinIsStruck: combatHitActionHandler = ({ hit, target }) => {
    if (hit.damage === 0 && oneIn(6)) {
        (target as Npc).say('Your pitiful attacks cannot hurt me!');
    }
};

export default {
    pluginId: 'rs:battle_cries',
    hooks: [
        { type: 'npc_attack', npcs: [...BARBARIANS], handler: barbarianSwings },
        { type: 'npc_attack', npcs: TROLL_THROWERS, handler: trollThrows },
        { type: 'npc_attack', npcs: GUARD_BANDIT, handler: guardSwings },
        { type: 'combat_hit', targets: 'npc', npcs: SALARIN, handler: salarinIsStruck },
    ],
} as ContentPlugin;
