import { actionHookMap } from '@engine/plugins/loader';
import type { Actor } from '@engine/world/actor/actor';
import combatHitPipe, { type CombatHitAction, type CombatHitActionHook } from './combat-hit.action';

jest.mock('@engine/plugins/loader', () => ({ actionHookMap: {} }));

const [, pipe] = combatHitPipe;

const player = { type: 'player', quests: [] } as unknown as Actor;
const goblin = { type: 'npc', key: 'rs:goblin' } as unknown as Actor;
const guard = { type: 'npc', key: 'rs:guard' } as unknown as Actor;

const landed = (overrides: Partial<CombatHitAction> = {}): CombatHitAction => ({
    hit: { damage: 1, kind: 'hit', combatType: 'melee', attackType: 'stab' },
    source: player,
    target: goblin,
    ...overrides,
});

describe('the combat hit pipe', () => {
    const ran: string[] = [];

    const hook = (name: string, filters: Partial<CombatHitActionHook> = {}): CombatHitActionHook => ({
        type: 'combat_hit',
        ...filters,
        handler: () => {
            ran.push(name);
        },
    });

    beforeEach(() => {
        ran.length = 0;
        actionHookMap.combat_hit = [
            hook('any'),
            hook('on npcs', { targets: 'npc' }),
            hook('from npcs', { sources: 'npc' }),
            hook('goblins', { npcs: ['rs:goblin'] }),
            hook('ranged', { combatTypes: 'ranged' }),
        ];
    });

    describe('a player hitting a goblin with melee', () => {
        it('should run the hooks for any hit, hits on NPCs and goblins', async () => {
            await pipe(landed());

            expect(ran).toEqual(['any', 'on npcs', 'goblins']);
        });
    });

    describe('a guard hitting a player', () => {
        it('should run the hooks for any hit and hits from NPCs', async () => {
            await pipe(landed({ source: guard, target: player }));

            expect(ran).toEqual(['any', 'from npcs']);
        });
    });

    describe('poison with no source', () => {
        it('should not match a source filter', async () => {
            await pipe(landed({ source: null, target: player, hit: { damage: 2, kind: 'poison' } }));

            expect(ran).toEqual(['any']);
        });
    });

    describe('with a quest-gated hook', () => {
        beforeEach(() => {
            actionHookMap.combat_hit = [hook('gated', { questRequirement: { questId: 'rs:cooks_assistant', stage: 5 } }), hook('open')];
        });

        it('should filter it on the player involved', async () => {
            await pipe(landed());

            expect(ran).toEqual(['open']);
        });
    });
});
