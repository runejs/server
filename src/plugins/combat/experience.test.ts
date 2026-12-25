import { readFileSync } from 'fs';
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

describe("the random events' guardians, and Chronozon", () => {
    const configs = ['0-499', '500-999', '4000-4499'].map(
        range =>
            JSON.parse(readFileSync(`data/config/npcs/imported/${range}.json`, 'utf8')) as Record<
                string,
                { cache?: { name?: string }; combat?: { experience_share?: number } }
            >,
    );
    const { ids } = JSON.parse(readFileSync('data/config/npc-registry.json', 'utf8')) as { ids: Record<string, number> };

    // River trolls 391-396, the strange plant 408, rock golems 413-418, zombies 419-424, shades 425-430, watchmen 431-436, tree spirits
    // 438-443 and 4470-4475: a sixteenth, RuneHQ's. Chronozon 667: a quarter, Lost City's
    it.each([
        [391, 396, 1 / 16],
        [408, 408, 1 / 16],
        [413, 436, 1 / 16],
        [438, 443, 1 / 16],
        [667, 667, 1 / 4],
        [4470, 4475, 1 / 16],
    ])('%i to %i give %d of it', (first, last, share) => {
        const guardians = configs.flatMap(file => Object.entries(file)).filter(([key]) => ids[key] >= first && ids[key] <= last);
        expect(guardians).toHaveLength(last - first + 1);
        for (const [key, npc] of guardians) {
            expect([key, npc.combat?.experience_share]).toEqual([key, share]);
        }
    });
});
