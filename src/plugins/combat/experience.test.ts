import type { CombatHitAction } from '@engine/action/pipe/combat-hit.action';
import { Skill } from '@engine/world/actor/skills';
import { createCombatActor } from './core/_testing';
import plugin from './experience.plugin';

jest.mock('@engine/config/config-handler', () => ({
    findItem: jest.fn(),
    findNpc: (key: string) => ({ combat: key === 'rs:abyssal_walker' ? { experienceShare: 0.25 } : { experienceShare: 1 } }),
}));

const grant = plugin.hooks![0].handler as (action: CombatHitAction) => void;

describe('the experience of a hit of 12', () => {
    const gained = (key: string) => {
        const player = createCombatActor('player');
        const addExp = jest.spyOn(player.actor.skills, 'addExp').mockImplementation(() => undefined);
        grant({
            hit: { damage: 12, kind: 'hit', combatType: 'melee', attackType: 'crush', stance: 'aggressive' },
            source: player.actor,
            target: createCombatActor('npc', key).actor,
        } as CombatHitAction);
        return addExp.mock.calls;
    };

    it('is four a point and a third of that for Hitpoints', () => {
        expect(gained('rs:goblin')).toEqual([
            [Skill.STRENGTH, 48],
            [Skill.HITPOINTS, 16],
        ]);
    });

    it("is a quarter of it on the Abyss's creatures", () => {
        expect(gained('rs:abyssal_walker')).toEqual([
            [Skill.STRENGTH, 12],
            [Skill.HITPOINTS, 4],
        ]);
    });
});
