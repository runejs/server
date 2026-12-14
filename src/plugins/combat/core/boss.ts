import type { Npc } from '@engine/world/actor/npc';
import { startCombat } from './combat-loop';
import { combatStateOf, hitpointsOf, isDying, maxHitpointsOf, setHitpoints } from './combat-state';
import { npcStrategy } from './strategies/npc';

export interface PhaseOptions {
    // The hitpoints it carries into the phase: the same number (`absolute`, the default, never above the phase's
    // full) or the same share of its full hitpoints (`ratio`)
    keepHitpoints?: 'absolute' | 'ratio';
}

/**
 * Moves a boss into its next phase: it becomes the phase's NPC config (its stats, style, spell, speed, animations,
 * dragonfire, everything the config says) and, if it was fighting, fights on against the same target with the
 * phase's strategy, its attack timer as it stood. A fight's strategy is read from the config when the fight
 * starts, which is why a phase is more than `changeType`. Where the boss stands is content's to change first.
 */
export const setPhase = (npc: Npc, key: string, { keepHitpoints = 'absolute' }: PhaseOptions = {}): void => {
    const state = combatStateOf(npc);
    const hitpoints = hitpointsOf(npc);
    const fullBefore = maxHitpointsOf(npc);
    const target = state.target;

    npc.changeType(key);
    const full = npc.skills.hitpoints.level;
    state.maxHitpoints = full;
    const carried = keepHitpoints === 'ratio' ? Math.round((hitpoints / Math.max(1, fullBefore)) * full) : hitpoints;
    setHitpoints(npc, Math.max(1, Math.min(full, carried)));

    if (target && !isDying(target) && !isDying(npc)) {
        startCombat(npc, target, npcStrategy(npc));
    }
};
