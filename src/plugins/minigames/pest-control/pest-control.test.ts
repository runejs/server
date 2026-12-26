import { readFileSync } from 'fs';
import { join } from 'path';
import type { WorldInstance } from '@engine/world/instances';
import { hitChance, maxHit, npcEffectiveLevel, roll } from '@plugins/combat/core/formulas';
import type { LandscapeObject } from '@runejs/filestore';
import { CREATURES, PORTALS, kindOf } from './data';
import { Defences } from './defences';
import { whoSails } from './lander';
import { experienceFor } from './rewards.plugin';

describe('Pest Control', () => {
    it('lets out seven kinds, each of five strengths, whose shares make a hundred', () => {
        const kinds = Object.values(CREATURES);
        expect(kinds).toHaveLength(7);
        expect(kinds.every(({ npcs }) => npcs.length === 5)).toBe(true);
        expect(kinds.reduce((sum, { weight }) => sum + weight, 0)).toBe(100);
        expect(kindOf('rs:torcher:3755')).toBe('torcher');
        expect(kindOf('rs:portal')).toBeUndefined();
        expect(PORTALS).toHaveLength(4);
    });

    describe('its lander', () => {
        const waiting = (count: number, priority = 0) => Array.from({ length: count }, (_, who) => ({ who, priority }));

        it('takes everybody, up to twenty-five, as they came', () => {
            expect(whoSails(waiting(7))).toEqual([0, 1, 2, 3, 4, 5, 6]);
            expect(whoSails(waiting(30))).toHaveLength(25);
            expect(whoSails(waiting(30))).not.toContain(25);
        });

        it('takes those first who were left behind', () => {
            expect(whoSails([...waiting(25), { who: 99, priority: 1 }])[0]).toBe(99);
        });
    });

    describe("its fort's defences", () => {
        const GATE = { x: 2670, y: 2592 };
        // Off the 435 cache's map: the eastern gate, and the barricade before it
        const piece = (objectId: number, x: number, y: number, orientation: number) => ({ objectId, x, y, orientation, type: 0, level: 0 });
        const OBJECTS = [piece(14233, 2670, 2592, 2), piece(14235, 2670, 2593, 2), piece(14227, 2676, 2585, 2)] as LandscapeObject[];
        // What it has the instance show, which is the client's to draw
        const instance = {
            hideGameObject: jest.fn(),
            spawnGameObject: jest.fn(),
            despawnGameObject: jest.fn(),
        } as unknown as WorldInstance;
        let defences: Defences;
        beforeEach(() => {
            defences = new Defences(instance, OBJECTS);
        });

        it('has a gate that opens and shuts, both leaves at once', () => {
            expect(defences.isShutGate(GATE)).toBe(true);
            expect(defences.isShutGate({ x: 2670, y: 2593 })).toBe(true);
            expect(defences.swing(GATE)).toBe(true);
            expect(defences.isShutGate(GATE)).toBe(false);
            // Swung out onto the next tiles east, as recorded
            expect(defences.swing({ x: 2671, y: 2593 })).toBe(true);
            expect(defences.isShutGate({ x: 2670, y: 2593 })).toBe(true);
        });

        it('has a gate that three blows destroy, which then moves no more', () => {
            expect([1, 2, 3, 4].map(() => defences.strike(GATE))).toEqual([true, true, true, false]);
            expect(defences.swing(GATE)).toBe(false);
        });

        it('leaves a ruin of the shape the 435 has it in, which is a wall', () => {
            defences.strike({ x: 2676, y: 2585 });
            expect(instance.spawnGameObject).toHaveBeenLastCalledWith(expect.objectContaining({ objectId: 14230, type: 0 }));
        });

        it('stands until it is torn down, nearest first', () => {
            const [nearest] = defences.standing({ x: 2676, y: 2584 });
            expect(Math.max(Math.abs(nearest.x - 2676), Math.abs(nearest.y - 2584))).toBeLessThanOrEqual(1);
        });
    });
});

const NPCS = JSON.parse(readFileSync(join(process.cwd(), 'data/config/npcs/imported/3500-3999.json'), 'utf-8'));

describe('what comes out of the portals', () => {
    it("has skills that come to the level the 435 has for it, or as little over it as the game's rounding", () => {
        const levels = Object.values(CREATURES)
            .flatMap(({ npcs }) => npcs.flat())
            // The fourth and the fifth spinner have a level of their own, in OSRS as here, with the same skills
            .filter(key => !['rs:spinner:3750', 'rs:spinner:3751'].includes(key))
            .map(key => {
                const { skills, cache } = NPCS[key];
                const strongest = Math.max(skills.attack + skills.strength, 1.5 * skills.ranged, 1.5 * skills.magic);
                return { key, over: (skills.defence + skills.hitpoints) / 4 + 0.325 * strongest - cache.combat_level };
            });
        expect(levels.filter(({ over }) => over < -0.2 || over >= 2)).toEqual([]);
    });
});

describe('the Void Knight', () => {
    const { skills, defensive_stats: worn } = NPCS['rs:void_knight'];
    /** Of so many blows by monsters of a level, the share that does harm: one that lands may still be for nothing. */
    const harms = (level: number, most: number, defence: number, bonus: number): number =>
        (hitChance(roll(npcEffectiveLevel(level), 0), roll(npcEffectiveLevel(defence), bonus)) * most) / (most + 1);

    it.each([
        // By the two strengths of each kind there were in the game recorded (rsprox 4041), and how many of each
        // What they hit with, and what gives them their greatest blow
        ['defilers', [46, 66], [46, 66], [37, 36], 'ranged', 0.167, 102],
        ['shifters', [47, 67], [37, 52], [177, 57], 'stab', 0.194, 288],
    ] as const)('is hurt by as many blows of the %s as recorded', (_who, levels, strengths, numbers, style, recorded, blows) => {
        const total = numbers[0] + numbers[1];
        const share = levels.reduce(
            (sum, level, at) =>
                sum + (harms(level, maxHit(npcEffectiveLevel(strengths[at]), 0), skills.defence, worn[style]) * numbers[at]) / total,
            0,
        );
        const spread = Math.sqrt((recorded * (1 - recorded)) / blows);
        expect(Math.abs(share - recorded)).toBeLessThan(1.5 * spread);
    });
});

describe("the Void Knights' training", () => {
    it.each([
        // On film: 5t7xTV5EbCk, 2 July 2006, and gE-CB-8XOw8, 1 December 2006
        ['strength', 68, 1, 770],
        ['prayer', 42, 1, 147],
        // A tenth more for a hundred points at once
        ['attack', 60, 100, 66_000],
    ] as const)('is worth, in %s at level %i for %i points, %i experience', (skill, level, points, experience) => {
        expect(experienceFor(skill, level, points)).toBe(experience);
    });
});
