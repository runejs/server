import { gameId } from '@engine/config/item-keys';
import { createCombatActor } from '@plugins/combat/core/_testing';
import boosts from './skillcape-boost.plugin';

jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/item-keys'),
    findItem: jest.fn(),
    findNpc: jest.fn(),
    widgets: { equipment: { widgetId: 387, containerId: 25 } },
}));

type Hook = { type: string; itemIds: number[]; handler: (action: unknown) => unknown };
const [putOn, operate] = boosts.hooks as unknown as Hook[];

/** A player at 99 in the cape's skill, now at `level`. */
const wearerOf = (skill: string, cape: string, level = 99) => {
    const player = createCombatActor('player');
    const stat = { level, exp: 13_034_431, levelForExp: 99 };
    Object.assign(player.actor, {
        skills: {
            get: () => stat,
            getSkillId: () => 0,
            getLevelForExp: () => 99,
            getLevel: () => stat.level,
            setLevel: (_: string, to: number) => (stat.level = to),
        },
        equipment: { has: () => true },
        outgoingPackets: { updateSkill: jest.fn() },
    });
    const itemId = gameId(cape);
    return {
        ...player,
        stat,
        skill,
        wear: (equipmentSlot?: string) => putOn.handler({ player: player.actor, itemId, equipmentSlot }),
        operate: () => operate.handler({ player: player.actor, itemId }),
    };
};

describe('a skillcape (the RuneScape wiki, 18 October 2006)', () => {
    it('raises its skill to 100 as it is put on, and again when operated once that has worn off', () => {
        const cook = wearerOf('cooking', 'rs:cooking_cape');
        cook.wear('back');
        expect(cook.stat.level).toBe(100);
        cook.operate();
        expect(cook.stat.level).toBe(100);
        cook.stat.level = 99;
        cook.operate();
        expect(cook.stat.level).toBe(100);
    });

    it('gives nothing to one who logs in wearing it', () => {
        const cook = wearerOf('cooking', 'rs:cooking_cape_t');
        cook.wear();
        expect(cook.stat.level).toBe(99);
    });

    it('does not fill a lowered skill, and has Prayer and Hitpoints once a minute', async () => {
        const priest = wearerOf('prayer', 'rs:prayer_cape', 40);
        await priest.advance(1);
        priest.operate();
        expect(priest.stat.level).toBe(41);
        await priest.advance(99);
        priest.operate();
        expect(priest.stat.level).toBe(41);
        await priest.advance(1);
        priest.operate();
        expect(priest.stat.level).toBe(42);
    });

    it('has a skill for every cape but the Quest point cape', () => {
        expect(operate.itemIds).toHaveLength(44);
        expect(operate.itemIds).not.toContain(gameId('rs:quest_cape'));
    });
});
