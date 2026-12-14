import type { Actor } from '@engine/world/actor/actor';
import { boostStat, drainCurrentStat, healStat } from './effects';

jest.mock('./npc-details', () => ({ npcDetailsOf: () => null }));

/**
 * A player-shaped actor with one stat, at a base of 70 from its experience.
 */
const withAttack = (level: number) => {
    const stat = { level, exp: 737_627 };
    const actor = {
        type: 'player',
        skills: {
            get: () => stat,
            setLevel: (_skill: string, value: number) => (stat.level = value),
            getLevelForExp: () => 70,
            getSkillId: () => 0,
        },
        outgoingPackets: { updateSkill: jest.fn() },
    } as unknown as Actor;
    return { actor, stat };
};

describe('potion stat changes, as 2004scape does them', () => {
    it('boosts an attack of 70 by 3 + 10% to 80, and a second dose does not stack', () => {
        const { actor, stat } = withAttack(70);
        boostStat(actor, 'attack', 3, 10);
        expect(stat.level).toBe(80);
        boostStat(actor, 'attack', 3, 10);
        expect(stat.level).toBe(80);
    });

    it('boosts a lowered attack by the full amount, from where it stands', () => {
        const { actor, stat } = withAttack(60);
        boostStat(actor, 'attack', 5, 15);
        expect(stat.level).toBe(75);
    });

    it('heals a lowered stat by 10 + 30% of the base, never past the base', () => {
        const { actor, stat } = withAttack(30);
        healStat(actor, 'attack', 10, 30);
        expect(stat.level).toBe(61);
        healStat(actor, 'attack', 10, 30);
        expect(stat.level).toBe(70);
    });

    it('drains from the current level', () => {
        const { actor, stat } = withAttack(80);
        drainCurrentStat(actor, 'attack', 2, 10);
        expect(stat.level).toBe(70);
    });
});
