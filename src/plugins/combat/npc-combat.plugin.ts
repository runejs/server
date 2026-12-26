import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Npc } from '@engine/world/actor/npc';
import { startCombat } from './core/combat-loop';
import { combatStateOf, isDying } from './core/combat-state';
import { startHunting } from './core/hunt';
import { isMeekTowards } from './core/meek';
import { npcDetailsOf } from './core/npc-details';
import { callOffRetreat, isRetreating, retreat, shouldRetreat } from './core/retreat';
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
 * How long after an NPC's last action (the tick it could next have attacked) a hit finds it ready to flinch again,
 * though it is still fighting: 2004Scape's `npc_retal_ready`, `%npc_action_delay + 8 < map_clock`.
 */
export const RETALIATE_READY_TICKS = 8;

/**
 * Whether a hit turns the NPC on whoever hit it, as 2004Scape's `npc_retal_ready` decides: when it is not fighting,
 * or when it is fighting but has not acted for a while (held where it cannot reach, chasing in vain). Anything else
 * it is busy with (a conversation, a script) it is left to.
 */
export const readyToRetaliate = (npc: Npc): boolean => {
    if (!npc.interaction.active) {
        return true;
    }
    const state = combatStateOf(npc);
    return state.target !== null && state.nextAttackTick + RETALIATE_READY_TICKS < npc.tickQueue.currentTick;
};

/**
 * An NPC that is hit turns on whoever hit it, if its config lets it and it is ready to (`readyToRetaliate`), and
 * flinches: its first swing comes half its attack rate after the hit, not at once.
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
    if (!combat.retaliates || isMeekTowards(npc, source) || !readyToRetaliate(npc)) {
        return;
    }
    npc.haltRandomMovement();
    const strategy = npcStrategy(npc);
    // Hit by someone it would not keep after, beyond its max range from home: it flees from them rather than giving
    // chase. OSRS capture (research MOVEMENT.md, n=1: an Outlaw hit from about 8 tiles off its spawn fled four
    // diagonal steps away, then turned back; a Man hit from about 5 off chased); agrees with Lost City 377's
    // npc_default_retaliate (feature #51, npc_inrange)
    if (strategy.holds && !strategy.holds(npc, source)) {
        retreat(npc, source);
        return;
    }
    // Hit again while it flees, by someone now within its range, it turns on them: the capture's Outlaw, hit a second
    // time from 7 off its spawn, came back at the player (research MOVEMENT.md, cap1534 t810-813)
    if (isRetreating(npc)) {
        callOffRetreat(npc);
    }
    const state = combatStateOf(npc);
    state.nextAttackTick = Math.max(state.nextAttackTick, npc.tickQueue.currentTick + retaliationDelay(npc));
    startCombat(npc, source, strategy);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:npc_combat',
    hooks: [
        { type: 'npc_init', handler: enterTheWorld },
        { type: 'combat_hit', targets: 'npc', handler: retaliate },
    ],
};

export default plugin;
