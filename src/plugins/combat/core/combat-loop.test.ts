import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './_testing';
import { setAttackRule } from './attack-rules';
import { onFightStart, startCombat } from './combat-loop';
import { combatStateOf, underAttackBy } from './combat-state';
import type { AttackStrategy } from './strategy';

jest.mock('@engine/config/config-handler', () => ({
    findItem: jest.fn(),
    findNpc: (key: string) =>
        ({ 'rs:death_spawn': { combat: { unnoticed: true } }, 'rs:loar_shade': { combat: { missesUnnoticed: true } } })[key],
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
        ['rs:loar_shade', 0],
    ])('should count %s against its target as %i attackers', async (key, attackers) => {
        const monster = createCombatActor('npc', key);
        startCombat(monster.actor, attacker.actor, strategy);
        await monster.advance(1);

        expect(strategy.perform).toHaveBeenCalledTimes(1);
        expect(underAttackBy(attacker.actor)).toHaveLength(attackers);
    });

    describe('leaves nothing of itself on either fighter', () => {
        const listeners = () => [attacker, target].map(({ leaveListeners }) => leaveListeners.size);
        const interruptions = () => attacker.interrupted.observers.length;
        let before: number[];
        let interruptionsBefore: number;

        beforeEach(() => {
            // What each fighter's own combat state listens for, whatever the fight
            [attacker, target].forEach(({ actor }) => combatStateOf(actor));
            before = listeners();
            interruptionsBefore = interruptions();
            startCombat(attacker.actor, target.actor, strategy);
            expect(listeners()).not.toEqual(before);
        });

        it('when it ends by itself, however often', async () => {
            for (let fight = 0; fight < 5; fight++) {
                combatStateOf(target.actor).dying = true;
                await attacker.advance(1);
                combatStateOf(target.actor).dying = false;
                expect(listeners()).toEqual(before);
                expect(interruptions()).toBe(interruptionsBefore);
                startCombat(attacker.actor, target.actor, strategy);
            }
        });

        it('when the target leaves the world, though the attacker has no turn after it', () => {
            target.leave();
            expect(attacker.leaveListeners.size).toBe(before[0]);
            expect(interruptions()).toBe(interruptionsBefore);
            expect(combatStateOf(attacker.actor).target).toBeNull();
        });

        it('when the attacker leaves the world', () => {
            attacker.leave();
            expect(target.leaveListeners.size).toBe(before[1]);
            expect(interruptions()).toBe(interruptionsBefore);
        });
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

        it('should not be begun by them either, struck by what was in the air', () => {
            (watcher.actor as unknown as Player).lock.hold('cutscene');

            startCombat(watcher.actor, target.actor, strategy);

            expect(watcher.actor.interact).not.toHaveBeenCalled();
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

    describe('against somebody in another place', () => {
        const [here, elsewhere] = ['here', 'elsewhere'].map(instanceId => ({ instanceId }));
        const isIn = ({ actor }: ReturnType<typeof createCombatActor>, instance: object) =>
            Object.defineProperty(actor, 'instance', { value: instance, configurable: true });

        beforeEach(() => {
            isIn(attacker, here);
            isIn(target, here);
            (target.actor as unknown as { visibleTo: () => boolean }).visibleTo = () => false;
        });

        it('should not start', () => {
            isIn(target, elsewhere);
            startCombat(attacker.actor, target.actor, strategy);
            expect(attacker.actor.interact).not.toHaveBeenCalled();
        });

        it('should end when one of them is taken away', async () => {
            startCombat(attacker.actor, target.actor, strategy);
            await attacker.advance(1);
            isIn(attacker, elsewhere);
            await attacker.advance(1);
            expect(attacker.interaction.active).toBe(false);
            expect(strategy.ended).toHaveBeenCalledWith(attacker.actor);
        });

        it("should start all the same with one of the player's own, whom nobody else sees", () => {
            isIn(target, elsewhere);
            (target.actor as unknown as { visibleTo: () => boolean }).visibleTo = () => true;
            startCombat(attacker.actor, target.actor, strategy);
            expect(attacker.actor.interact).toHaveBeenCalled();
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

        it('should end, without another swing, when a rule asked at every swing refuses it', async () => {
            let allowed = true;
            const asked: string[] = [];
            const rule = (_player: Player, _target: Actor, _means: string, moment: string): string | undefined => {
                asked.push(moment);
                return allowed ? undefined : '';
            };
            setAttackRule('test', rule, { everySwing: true });
            await attacker.advance(1);
            allowed = false;
            await attacker.advance(4);
            setAttackRule('test', () => undefined);

            // Asked for a swing, not for every tick between two
            expect(asked).toEqual(['swing', 'swing']);
            expect(strategy.perform).toHaveBeenCalledTimes(1);
            expect(attacker.interaction.active).toBe(false);
            expect(strategy.ended).toHaveBeenCalledTimes(1);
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

        it('should leave a fight it is in as it is', async () => {
            const other = createCombatActor('npc');
            startCombat(attacker.actor, other.actor, strategy);
            void attacker.actor.delayManager.applyDelay(5).catch(() => undefined);

            startCombat(attacker.actor, target.actor, strategy);

            expect(attacker.actor.interact).toHaveBeenCalledTimes(1);
            expect(combatStateOf(attacker.actor).target).toBe(other.actor);
        });
    });

    describe('a creature that wanders', () => {
        it('should be halted as its fight begins', () => {
            startCombat(target.actor, attacker.actor, strategy);

            expect(target.actor.haltRandomMovement).toHaveBeenCalledTimes(1);
        });

        it('should go on wandering where its fight is refused: it would stand still for good', () => {
            void target.actor.delayManager.applyDelay(5).catch(() => undefined);
            startCombat(target.actor, attacker.actor, strategy);

            combatStateOf(attacker.actor).dying = true;
            const free = createCombatActor('npc');
            startCombat(free.actor, attacker.actor, strategy);

            expect(target.actor.haltRandomMovement).not.toHaveBeenCalled();
            expect(free.actor.haltRandomMovement).not.toHaveBeenCalled();
        });
    });
});
