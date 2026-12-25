import type { CombatHitAction } from '@engine/action/pipe/combat-hit.action';
import { random } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { createCombatActor } from '@plugins/combat/core/_testing';
import plugin, { turnOf } from './imp.plugin';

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

describe("an imp's timer", () => {
    const turn = (roll: number) => {
        (random as jest.Mock).mockReturnValue(roll);
        const { actor } = createCombatActor('npc', 'rs:imp');
        const playAnimation = jest.fn();
        const teleport = jest.fn();
        Object.assign(actor, {
            instance: { playGraphic: jest.fn() },
            pathfinding: { tileFlags: () => 0 },
            interaction: { active: false },
            resumeWandering: jest.fn(),
            playAnimation,
            teleport,
        });
        turnOf(actor as unknown as Npc);
        return [teleport.mock.calls.length, ...playAnimation.mock.calls.map(([animation]) => animation)];
    };

    it('has it off one time in four, and laughing, strutting or scratching the others', () => {
        expect([0.1, 0.3, 0.6, 0.9].map(turn)).toEqual([[1], [0, 4287], [0, 4288], [0, 4289]]);
    });
});
