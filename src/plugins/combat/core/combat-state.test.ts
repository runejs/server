import { createCombatActor } from './_testing';
import { IN_COMBAT_TICKS, combatStateOf, underAttackBy } from './combat-state';

jest.mock('@engine/config/config-handler', () => ({ findItem: jest.fn(), findNpc: jest.fn() }));

describe('who an actor is under attack by', () => {
    it('should count an attacker for eight ticks from its swing', async () => {
        const target = createCombatActor('player');
        const goblin = createCombatActor('npc');
        combatStateOf(target.actor).attackers.set(goblin.actor, target.actor.tickQueue.currentTick);

        expect(underAttackBy(target.actor)).toEqual([goblin.actor]);

        await target.advance(IN_COMBAT_TICKS - 1);
        expect(underAttackBy(target.actor)).toEqual([goblin.actor]);

        await target.advance(1);
        expect(underAttackBy(target.actor)).toEqual([]);
    });

    it('should stop counting an attacker that is dying, so its killer may fight the next one at once', () => {
        const target = createCombatActor('player');
        const goblin = createCombatActor('npc');
        combatStateOf(target.actor).attackers.set(goblin.actor, target.actor.tickQueue.currentTick);

        combatStateOf(goblin.actor).dying = true;

        expect(underAttackBy(target.actor)).toEqual([]);
    });

    it('should stop counting an NPC that has left the world', () => {
        const target = createCombatActor('player');
        const goblin = createCombatActor('npc');
        combatStateOf(target.actor).attackers.set(goblin.actor, target.actor.tickQueue.currentTick);

        Object.assign(goblin.actor, { exists: false });

        expect(underAttackBy(target.actor)).toEqual([]);
    });
});
