import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Npc } from '@engine/world/actor/npc';
import { startCombat } from './core/combat-loop';
import { combatStateOf, isDying } from './core/combat-state';
import { startHunting } from './core/hunt';
import { npcDetailsOf } from './core/npc-details';
import { isRetreating, retreat, shouldRetreat } from './core/retreat';
import { npcStrategy, retaliationDelay } from './core/strategies/npc';

/**
 * How far an aggressive NPC looks for players when its config does not say.
 */
const DEFAULT_AGGRESSION_RADIUS = 3;

/**
 * An NPC with a combat block enters the world at full hitpoints, and remembers what full is. An aggressive one
 * starts looking for players.
 */
const enterTheWorld: npcInitActionHandler = ({ npc }) => {
    const combat = npcDetailsOf(npc)?.combat;
    if (!combat) {
        return;
    }
    combatStateOf(npc).maxHitpoints = npc.skills.hitpoints.level;
    if (combat.aggressive) {
        startHunting(npc, combat.aggressionRadius ?? DEFAULT_AGGRESSION_RADIUS);
    }
};

/**
 * An NPC that is hit while not already fighting turns on whoever hit it, if its config lets it.
 */
const retaliate: combatHitActionHandler = ({ source, target }) => {
    const npc = target as Npc;
    const combat = npcDetailsOf(npc)?.combat;
    if (!combat || !source || isDying(npc) || isDying(source)) {
        return;
    }
    // Hurt enough, it runs rather than fights back, whatever it was doing and whether or not it would fight
    if (shouldRetreat(npc)) {
        retreat(npc, source);
        return;
    }
    if (!combat.retaliates || npc.interaction.active || isRetreating(npc)) {
        return;
    }
    npc.haltRandomMovement();
    // The flinch: the first swing back comes after half the attack rate, not at once
    const state = combatStateOf(npc);
    state.nextAttackTick = Math.max(state.nextAttackTick, npc.tickQueue.currentTick + retaliationDelay(npc));
    startCombat(npc, source, npcStrategy(npc));
};

const plugin: ContentPlugin = {
    pluginId: 'rs:npc_combat',
    hooks: [
        { type: 'npc_init', handler: enterTheWorld },
        { type: 'combat_hit', targets: 'npc', handler: retaliate },
    ],
};

export default plugin;
