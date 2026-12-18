import type { CombatHitAction } from '@engine/action/pipe/combat-hit.action';
import { random } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { createCombatActor } from '@plugins/combat/core/_testing';
import plugin from './imp.plugin';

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
