import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './_testing';
import { onFightStart, startCombat } from './combat-loop';
import { combatStateOf, underAttackBy } from './combat-state';
import type { AttackStrategy } from './strategy';

jest.mock('@engine/config/config-handler', () => ({
    findItem: jest.fn(),
    findNpc: (key: string) => (key === 'rs:death_spawn' ? { combat: { unnoticed: true } } : undefined),
}));

describe('the combat loop', () => {
    let attacker: ReturnType<typeof createCombatActor>;
    let target: ReturnType<typeof createCombatActor>;
    let strategy: jest.Mocked<AttackStrategy>;

    beforeEach(() => {
        attacker = createCombatActor('player');
        target = createCombatActor('npc');
        strategy = {
            reach: jest.fn((_attacker: Actor, _target: Actor) => true),
            speed: jest.fn((_attacker: Actor) => 4),
            perform: jest.fn(),
            ended: jest.fn(),
        };
    });

    it('should tell content as a fight is set out on, before a swing', () => {
        const told = jest.fn();
        onFightStart('test', told);

        startCombat(attacker.actor, target.actor, strategy);
        onFightStart('test', () => undefined);

        expect(told).toHaveBeenCalledWith(attacker.actor, target.actor);
        expect(strategy.perform).not.toHaveBeenCalled();
    });

    it.each([
        ['rs:goblin', 1],
        ['rs:death_spawn', 0],
    ])('should count %s against its target as %i attackers', async (key, attackers) => {
        const monster = createCombatActor('npc', key);
        startCombat(monster.actor, attacker.actor, strategy);
        await monster.advance(1);

        expect(strategy.perform).toHaveBeenCalledTimes(1);
        expect(underAttackBy(attacker.actor)).toHaveLength(attackers);
    });

    describe('against a player watching a cutscene', () => {
        let watcher: ReturnType<typeof createCombatActor>;

        beforeEach(() => {
            watcher = createCombatActor('player');
        });

        it('should not start', () => {
            (watcher.actor as unknown as Player).lock.hold('cutscene');

            startCombat(attacker.actor, watcher.actor, strategy);

            expect(attacker.actor.interact).not.toHaveBeenCalled();
        });

        it('should end when the cutscene starts mid-fight', async () => {
            startCombat(attacker.actor, watcher.actor, strategy);
            await attacker.advance(1);
            (watcher.actor as unknown as Player).lock.hold('cutscene');

            await attacker.advance(1);

            expect(attacker.interaction.active).toBe(false);
            expect(strategy.ended).toHaveBeenCalledWith(attacker.actor);
        });
    });

    describe('once started', () => {
        beforeEach(() => {
            startCombat(attacker.actor, target.actor, strategy);
        });

        it('should make the target the interaction, repeating and without an arrive delay', () => {
            expect(attacker.actor.interact).toHaveBeenCalledWith(
                expect.objectContaining({ target: { kind: 'actor', actor: target.actor }, repeat: true, arriveDelay: false }),
            );
            expect(combatStateOf(attacker.actor).target).toBe(target.actor);
        });

        it("should ask the strategy about reach, not the slot's distance", () => {
            attacker.interaction.request?.reach?.(attacker.actor, { kind: 'actor', actor: target.actor });

            expect(strategy.reach).toHaveBeenCalledWith(attacker.actor, target.actor);
        });

        it('should swing on the first tick in reach', async () => {
            await attacker.advance(1);

            expect(strategy.perform).toHaveBeenCalledTimes(1);
        });

        it('should swing again after the weapon speed, and not before', async () => {
            await attacker.advance(4);
            expect(strategy.perform).toHaveBeenCalledTimes(1);

            await attacker.advance(1);
            expect(strategy.perform).toHaveBeenCalledTimes(2);
        });

        it('should keep the attack timer when a new fight starts', async () => {
            await attacker.advance(1);
            const other = createCombatActor('npc');

            startCombat(attacker.actor, other.actor, strategy);
            await attacker.advance(1);

            expect(strategy.perform).toHaveBeenCalledTimes(1);
        });

        it('should count as in combat from the first swing', async () => {
            await attacker.advance(1);

            expect(combatStateOf(attacker.actor).lastCombatTick).toBe(attacker.tickQueue.currentTick);
        });

        it('should end when the target starts dying', async () => {
            await attacker.advance(1);
            combatStateOf(target.actor).dying = true;

            await attacker.advance(1);

            expect(attacker.interaction.active).toBe(false);
            expect(combatStateOf(attacker.actor).target).toBeNull();
            expect(strategy.ended).toHaveBeenCalledWith(attacker.actor);
        });

        it('should end when the attacker does something else', async () => {
            attacker.interrupted.next('movement');

            expect(combatStateOf(attacker.actor).target).toBeNull();
            expect(strategy.ended).toHaveBeenCalledTimes(1);
        });
    });

    describe('against a target that is already dying', () => {
        it('should not start', () => {
            combatStateOf(target.actor).dying = true;

            startCombat(attacker.actor, target.actor, strategy);

            expect(attacker.actor.interact).not.toHaveBeenCalled();
        });
    });

    describe('when the attacker is delayed', () => {
        it('should not start, and should not remember the target', () => {
            (attacker.actor.interact as jest.Mock).mockImplementation(() => undefined);

            startCombat(attacker.actor, target.actor, strategy);

            expect(combatStateOf(attacker.actor).target).toBeNull();
        });
    });
});
