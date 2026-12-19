import { actionHookMap } from '@engine/plugins/loader';
import type { Actor } from '@engine/world/actor/actor';
import combatModifierPipe, { type CombatModifierAction, type CombatModifierActionHook } from './combat-modifier.action';

jest.mock('@engine/plugins/loader', () => ({ actionHookMap: {} }));

const [, pipe] = combatModifierPipe;

const roll = (overrides: Partial<CombatModifierAction> = {}): CombatModifierAction => ({
    stage: 'accuracy',
    combatType: 'melee',
    attackType: 'stab',
    attacker: {} as Actor,
    defender: {} as Actor,
    multipliers: [],
    bonuses: [],
    ...overrides,
});

describe('the combat modifier pipe', () => {
    afterEach(() => {
        actionHookMap.combat_modifier = [];
    });

    describe('with a hook for every stage and one for accuracy only', () => {
        beforeEach(() => {
            actionHookMap.combat_modifier = [
                {
                    type: 'combat_modifier',
                    handler: action => {
                        action.multipliers.push(1.05);
                    },
                },
                {
                    type: 'combat_modifier',
                    stages: 'accuracy',
                    handler: action => {
                        action.multipliers.push(1.1);
                    },
                },
                {
                    type: 'combat_modifier',
                    stages: ['maxHit', 'damage'],
                    handler: action => {
                        action.multipliers.push(0);
                    },
                },
            ] as CombatModifierActionHook[];
        });

        it('should run every hook that matches the stage, in order', async () => {
            const action = roll({ stage: 'accuracy' });

            await pipe(action);

            expect(action.multipliers).toEqual([1.05, 1.1]);
        });

        it('should run the damage hooks for the damage stage', async () => {
            const action = roll({ stage: 'damage' });

            await pipe(action);

            expect(action.multipliers).toEqual([1.05, 0]);
        });
    });

    describe('with a hook for ranged only', () => {
        beforeEach(() => {
            actionHookMap.combat_modifier = [
                {
                    type: 'combat_modifier',
                    combatTypes: 'ranged',
                    handler: action => {
                        action.multipliers.push(1.15);
                    },
                },
            ] as CombatModifierActionHook[];
        });

        it('should leave a melee roll alone', async () => {
            const action = roll({ combatType: 'melee' });

            await pipe(action);

            expect(action.multipliers).toEqual([]);
        });
    });

    describe('with an asynchronous hook', () => {
        beforeEach(() => {
            actionHookMap.combat_modifier = [
                {
                    type: 'combat_modifier',
                    handler: async action => {
                        await Promise.resolve();
                        action.multipliers.push(2);
                    },
                },
            ] as CombatModifierActionHook[];
        });

        it('should wait for it before the roll goes on', async () => {
            const action = roll();

            await pipe(action);

            expect(action.multipliers).toEqual([2]);
        });
    });
});
