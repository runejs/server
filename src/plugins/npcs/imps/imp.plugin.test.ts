import type { CombatHitAction } from '@engine/action/pipe/combat-hit.action';
import { random } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { createCombatActor } from '@plugins/combat/core/_testing';
import plugin, { takeATurn } from './imp.plugin';

jest.mock('@engine/util/rng', () => ({ random: jest.fn() }));
jest.mock('@engine/world', () => ({ activeWorld: { chunkManager: { getTile: () => ({ blocked: false }) } } }));

/**
 * An imp hit: one hit in ten that it survives sends it off in a puff of smoke (2004Scape's ai_queue2 for imps).
 */
describe('an imp hit', () => {
    const hit = plugin.hooks.find(hook => hook.type === 'combat_hit')!.handler as (action: CombatHitAction) => void;
    const imp = () => {
        const { actor } = createCombatActor('npc', 'rs:imp');
        Object.assign(actor, { instance: { playGraphic: jest.fn() }, pathfinding: { tileFlags: () => 0 } });
        actor.skills.setLevel('hitpoints', 5);
        return actor as unknown as Npc & { teleport: jest.Mock };
    };

    it('teleports on the one roll in ten, when it survives the hit', () => {
        (random as jest.Mock).mockReturnValue(0.05);
        const npc = imp();
        hit({ target: npc } as unknown as CombatHitAction);
        expect(npc.teleport).toHaveBeenCalledTimes(1);
        expect((npc.instance.playGraphic as jest.Mock).mock.calls.map(call => call[1])).toEqual([86, 86]);
    });

    it('stays on the other nine', () => {
        (random as jest.Mock).mockReturnValue(0.5);
        const npc = imp();
        hit({ target: npc } as unknown as CombatHitAction);
        expect(npc.teleport).not.toHaveBeenCalled();
    });

    it('does not teleport from a killing blow', () => {
        (random as jest.Mock).mockReturnValue(0.05);
        const npc = imp();
        npc.skills.setLevel('hitpoints', 0);
        hit({ target: npc } as unknown as CombatHitAction);
        expect(npc.teleport).not.toHaveBeenCalled();
    });
});

/** The timer of an imp left alone: one time in four the smoke, else one of the three antics recorded. */
describe("an imp's timer", () => {
    const imp = () => {
        const { actor } = createCombatActor('npc', 'rs:imp');
        Object.assign(actor, { instance: { playGraphic: jest.fn() }, pathfinding: { tileFlags: () => 0 } });
        return actor as unknown as Npc & { teleport: jest.Mock; playAnimation: jest.Mock; resumeWandering: jest.Mock };
    };
    const rolls = (...values: number[]) => {
        (random as jest.Mock).mockReset().mockReturnValue(0);
        values.forEach(value => (random as jest.Mock).mockReturnValueOnce(value));
    };

    it('sends it off below a quarter', () => {
        rolls(0.24);
        const npc = imp();
        takeATurn(npc);
        expect(npc.teleport).toHaveBeenCalledTimes(1);
        expect(npc.playAnimation).not.toHaveBeenCalled();
    });

    it.each([
        ['laughs', 0, 4287],
        ['flaps like a chicken', 0.5, 4288],
        ['scratches itself', 0.99, 4289],
    ])('else it %s, and goes on wandering', (_what, roll, animation) => {
        rolls(0.25, roll);
        const npc = imp();
        takeATurn(npc);
        expect(npc.teleport).not.toHaveBeenCalled();
        expect(npc.playAnimation.mock.calls).toEqual([[animation]]);
        expect(npc.resumeWandering).toHaveBeenCalled();
    });
});
