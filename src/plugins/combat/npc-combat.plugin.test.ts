import type { Npc } from '@engine/world/actor/npc';
import { createCombatActor } from './core/_testing';
import { combatStateOf } from './core/combat-state';
import { RETALIATE_READY_TICKS, readyToRetaliate } from './npc-combat.plugin';

/**
 * When a hit turns an NPC on whoever hit it, and flinches it, as 2004Scape's npc_retal_ready decides: when it is not
 * fighting, or when it is but its last action delay ran out more than 8 ticks ago.
 */
describe('an NPC ready to retaliate', () => {
    const npcAt = (tick: number) => {
        const harness = createCombatActor('npc', 'rs:guard');
        const npc = harness.actor as unknown as Npc;
        npc.tickQueue.currentTick = tick;
        return { npc, harness };
    };

    it('is ready when it is not fighting', () => {
        const { npc } = npcAt(100);
        expect(readyToRetaliate(npc)).toBe(true);
    });

    it('is not ready while fighting and lately able to act: its swing comes as it would', () => {
        const { npc, harness } = npcAt(100);
        harness.interaction.active = true;
        const state = combatStateOf(npc);
        state.target = harness.actor;
        state.nextAttackTick = 100 - RETALIATE_READY_TICKS;
        expect(readyToRetaliate(npc)).toBe(false);
    });

    it('is ready again while still fighting once it has not acted for more than 8 ticks, and flinches anew', () => {
        const { npc, harness } = npcAt(100);
        harness.interaction.active = true;
        const state = combatStateOf(npc);
        state.target = harness.actor;
        state.nextAttackTick = 100 - RETALIATE_READY_TICKS - 1;
        expect(readyToRetaliate(npc)).toBe(true);
    });

    it('is left to anything else it is busy with, a conversation or a script', () => {
        const { npc, harness } = npcAt(100);
        harness.interaction.active = true;
        combatStateOf(npc).target = null;
        expect(readyToRetaliate(npc)).toBe(false);
    });
});
