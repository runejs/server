import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Npc } from '@engine/world/actor/npc';
import { startCombat } from './core/combat-loop';
import { combatStateOf, isDying } from './core/combat-state';
import { npcDetailsOf } from './core/npc-details';
import { npcStrategy, retaliationDelay } from './core/strategies/npc';

/**
 * An NPC with a combat block enters the world at full hitpoints, and remembers what full is.
 */
const rememberFullHitpoints: npcInitActionHandler = ({ npc }) => {
    if (npcDetailsOf(npc)?.combat) {
        combatStateOf(npc).maxHitpoints = npc.skills.hitpoints.level;
    }
};

/**
 * An NPC that is hit while not already fighting turns on whoever hit it, if its config lets it.
 */
const retaliate: combatHitActionHandler = ({ source, target }) => {
    const npc = target as Npc;
    const combat = npcDetailsOf(npc)?.combat;
    if (!combat?.retaliates || !source || npc.interaction.active || isDying(npc) || isDying(source)) {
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
        { type: 'npc_init', handler: rememberFullHitpoints },
        { type: 'combat_hit', targets: 'npc', handler: retaliate },
    ],
};

export default plugin;
