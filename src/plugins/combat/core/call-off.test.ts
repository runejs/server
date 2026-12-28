import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { createCombatActor } from './_testing';
import { callOffFight } from './call-off';
import { startCombat } from './combat-loop';
import { combatStateOf } from './combat-state';
import { isRetreating, retreat } from './retreat';
import type { AttackStrategy } from './strategy';
import { standDown } from './turn-on';

jest.mock('@engine/config/config-handler', () => ({ findItem: jest.fn(), findNpc: jest.fn() }));

const OUT_OF_REACH: AttackStrategy = { reach: () => false, speed: () => 4, perform: jest.fn(), ended: jest.fn() };

describe('calling a fight off', () => {
    const fighters = () => {
        const foe = createCombatActor('npc');
        const player = createCombatActor('player');
        const steps = jest.fn();
        Object.assign(foe.actor, { initialPosition: new Position(3200, 3200, 0), pathfinding: { canStep: () => true } });
        Object.assign(foe.actor.walkingQueue, { chooseInTurn: steps, clear: jest.fn() });
        Object.assign(player.actor, { position: new Position(3205, 3205, 0) });
        return { foe, npc: foe.actor as unknown as Npc, player: player.actor as unknown as Player, steps };
    };

    it.each([
        ['a boss weakened', callOffFight],
        ['a foe who yields', standDown],
    ])('has %s set out for nobody', (_, end) => {
        const { foe, npc, player } = fighters();
        startCombat(npc, player, OUT_OF_REACH);
        expect(foe.interaction.active).toBe(true);
        end(npc, player);
        expect(foe.interaction.active).toBe(false);
        expect(npc.walkingQueue.clear).toHaveBeenCalled();
        expect([combatStateOf(npc).target, combatStateOf(player).target]).toEqual([null, null]);
    });

    it.each([
        ['a boss weakened', callOffFight],
        ['a foe who yields', standDown],
    ])('has %s run from nobody', async (_, end) => {
        const { foe, npc, player, steps } = fighters();
        void retreat(npc, player, 10);
        await foe.advance(2);
        expect(isRetreating(npc)).toBe(true);
        expect(steps).toHaveBeenCalled();
        steps.mockClear();
        end(npc, player);
        await foe.advance(3);
        expect(isRetreating(npc)).toBe(false);
        expect(steps).not.toHaveBeenCalled();
    });
});
