import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ChunkManager } from '@engine/world/map/chunk-manager';
import {
    ADDED_BY_2006,
    STANDS_STILL,
    classifyId,
    exclusionOf,
    isObjectNow,
    itemExclusionOf,
    itemMeant,
    itemRenamed,
    placedBy2006,
    wanderOf,
} from './classify';
import { floorFlagsOf, floorShutSince, parseNpcSection, parseSection } from './placements';

describe("2004scape's NPC placements", () => {
    it("are read from a map square's NPC section, local z as y", () => {
        const text = ['==== MAP ====', '0 0 0: h0', '==== NPC ====', '0 28 15: 149', '1 3 63: 0', 'not a line', '==== OBJ ===='].join('\n');
        expect(parseNpcSection(text, 50, 50)).toEqual([
            { id: 149, x: 3228, y: 3215, level: 0, square: '50_50' },
            { id: 0, x: 3203, y: 3263, level: 1, square: '50_50' },
        ]);
        expect(parseNpcSection('==== MAP ====', 50, 50)).toEqual([]);
    });

    it('are one to a tile, where the source has an NPC there twice', () => {
        const text = ['==== NPC ====', '0 38 52: 329', '0 38 52: 329', '0 38 52: 330', '1 38 52: 329'].join('\n');
        expect(parseNpcSection(text, 50, 50).map(({ id, level }) => [id, level])).toEqual([
            [329, 0],
            [330, 0],
            [329, 1],
        ]);
    });
});

describe("a source's ground items", () => {
    it("are read from a map square's OBJ section, with their counts", () => {
        const text = ['==== NPC ====', '0 28 15: 149', '==== OBJ ====', '0 5 12: 946 1', '1 3 63: 995 25', '0 1 2: 1925'].join('\n');
        expect(parseSection(text, 'OBJ', 50, 50)).toEqual([
            { id: 946, x: 3205, y: 3212, level: 0, square: '50_50', count: 1 },
            { id: 995, x: 3203, y: 3263, level: 1, square: '50_50', count: 25 },
            { id: 1925, x: 3201, y: 3202, level: 0, square: '50_50', count: 1 },
        ]);
    });

    it('are imported when the 435 item of the id has their name, and left out for a hand spawn beside them or a changed floor', () => {
        const facts = {
            nameSource: 'Bucket',
            name435: 'Bucket',
            sameModel: false,
            hasKey: true,
            handSpawnNear: false,
            floorChanged: false,
            objectNow: false,
        };
        expect(itemExclusionOf(facts)).toBeNull();
        expect(itemExclusionOf({ ...facts, objectNow: true })).toEqual({ reason: 'object' });
        expect(itemExclusionOf({ ...facts, name435: 'bucket' })).toBeNull();
        expect(itemExclusionOf({ ...facts, name435: 'Pot' })).toEqual({ reason: 'id' });
        // Renamed by 2006, the same model: Lost City's Cog is the 435's White cog
        expect(itemExclusionOf({ ...facts, nameSource: 'Cog', name435: 'White cog', sameModel: true })).toBeNull();
        expect(itemRenamed({ ...facts, nameSource: 'Cog', name435: 'White cog', sameModel: true })).toBe(true);
        expect(itemRenamed(facts)).toBe(false);
        // Renamed and redrawn, so known by name alone; the same words on another item are not enough
        expect(itemExclusionOf({ ...facts, nameSource: 'Bolts', name435: 'Bronze bolts' })).toBeNull();
        expect(itemExclusionOf({ ...facts, nameSource: 'Bolts', name435: 'Iron bolts' })).toEqual({ reason: 'id' });
        expect(itemExclusionOf({ ...facts, name435: null })).toEqual({ reason: 'id' });
        expect(itemExclusionOf({ ...facts, hasKey: false })).toEqual({ reason: 'key' });
        expect(itemExclusionOf({ ...facts, handSpawnNear: true })).toEqual({ reason: 'near-hand-spawn' });
        expect(itemExclusionOf({ ...facts, floorChanged: true })).toEqual({ reason: 'floor' });
    });
});

describe("the source's slips among the ground items", () => {
    it("are put right on their own tile alone: the seers' garlic", () => {
        expect(itemMeant(155, { x: 2714, y: 3478, level: 0 })).toBe(1550);
        expect(itemMeant(155, { x: 2714, y: 3479, level: 0 })).toBe(155);
        expect(itemMeant(1550, { x: 2646, y: 3299, level: 0 })).toBe(1550);
    });
});

describe('what had become an object of the map by October 2006', () => {
    const spawned = (square: string) =>
        JSON.parse(readFileSync(join('data', 'config', 'item-spawns', 'imported', `m${square}.json`), 'utf8'));

    it.each([
        ['the dwarf remains', 0, 'rs:dwarf_remains', '40_53', { x: 2567, y: 3444, level: 2 }],
        ["the Dig Site's stone tablet", 699, 'rs:stone_tablet', '52_152', { x: 3374, y: 9747, level: 0 }],
        ['the same, in the second copy of that dungeon', 699, 'rs:stone_tablet', '52_153', { x: 3374, y: 9811, level: 0 }],
    ])('is not laid down as an item: %s', (_name, id, item, square, at) => {
        expect(isObjectNow(id, at)).toBe(true);
        expect(isObjectNow(id, { ...at, x: at.x + 1 })).toBe(false);
        expect(spawned(square).filter((spawn: { item: string }) => spawn.item === item)).toEqual([]);
    });
});

describe("the source's floor flags", () => {
    it("are read from a square's MAP section, by world tile and level, 0 where a tile has none or there is no map", () => {
        const source = mkdtempSync(join(tmpdir(), 'floor-flags-'));
        try {
            mkdirSync(join(source, 'maps'));
            const map = ['==== MAP ====', '0 41 56: h35 o123 f1 u63', '1 41 56: h37 f2', '0 2 3: h4', '==== LOC ====', '0 2 3: 4736 22 3'];
            writeFileSync(join(source, 'maps', 'm47_52.jm2'), map.join('\n'));
            const flags = floorFlagsOf(source);
            expect([flags(3049, 3384, 0), flags(3049, 3384, 1), flags(3010, 3331, 0), flags(3200, 3200, 0)]).toEqual([1, 2, 0, 0]);
        } finally {
            rmSync(source, { recursive: true, force: true });
        }
    });

    it("say whether a floor is shut since, asked of the layer the 435 map has there: a bridge's where it has one, and else the ground's", () => {
        const source = mkdtempSync(join(tmpdir(), 'floor-flags-'));
        try {
            mkdirSync(join(source, 'maps'));
            const [BLOCKED, BRIDGE] = [1, 2];
            // By their tiles' x: the seat of Sir Ren Itchood, a bridge shut since, a bridge gone since from over water, ground shut since, open ground
            const now: [ground: number, above: number][] = [
                [0, BRIDGE | BLOCKED],
                [0, BRIDGE | BLOCKED],
                [BLOCKED, 0],
                [BLOCKED, 0],
                [0, 0],
            ];
            const then = ['1 0 0: h10 f3', '1 1 0: f2', '0 2 0: f1', '1 2 0: f2', '0 3 0: f4'];
            writeFileSync(join(source, 'maps', 'm38_77.jm2'), ['==== MAP ====', ...then].join('\n'));
            const chunks = new ChunkManager();
            const tileSettings = [0, 1, 2, 3].map(() => Array.from({ length: 64 }, () => new Array<number>(64).fill(0)));
            now.forEach(([ground, above], x) => {
                tileSettings[0][x][0] = ground;
                tileSettings[1][x][0] = above;
            });
            chunks.regionMap.set('38,77', { objects: [], mapFile: { tileSettings } } as never);
            const isShut = floorShutSince(source, chunks);
            expect(now.map((_, x) => isShut({ x: 38 * 64 + x, y: 77 * 64, level: 0 }))).toEqual([false, true, false, true, false]);
        } finally {
            rmSync(source, { recursive: true, force: true });
        }
    });
});

describe('an id, 2004scape against 435', () => {
    it('is the same NPC by name, with its models or remade ones, or renamed with the same models', () => {
        expect(classifyId({ name: 'Man', models: [1, 2] }, { name: 'Man', models: [1, 2] })).toBe('same');
        expect(classifyId({ name: 'Man', models: [1, 2] }, { name: 'man', models: [3] })).toBe('remodelled');
        expect(classifyId({ name: 'Jakut', models: [5] }, { name: 'Jukat', models: [5] })).toBe('renamed');
        // Renamed and remade: only a reviewed rename says so
        const renamed = { 'hill giant': ['giant'] };
        expect(classifyId({ name: 'Giant', models: [2870] }, { name: 'Hill Giant', models: [17463] }, renamed)).toBe('renamed');
        expect(classifyId({ name: 'Dwarf', models: [2970] }, { name: 'Guard', models: [2971] }, renamed)).toBe('other');
    });

    it('is another NPC, or a nameless one shown by a varbit, otherwise', () => {
        expect(classifyId({ name: 'Tree', models: [5] }, { name: 'Goblin', models: [6] })).toBe('other');
        expect(classifyId({ name: 'Reldo', models: [5] }, { name: null, models: [] })).toBe('unnamed');
        expect(classifyId({ name: 'Reldo', models: [5] }, { name: null, models: [], forms: ['Reldo', 'Reldo'] })).toBe('transforms');
        expect(classifyId({ name: 'Elena', models: [5] }, { name: null, models: [], forms: ['Someone else'] })).toBe('unnamed');
        // Nameless and turning into others in both: the same NPC at the same id
        expect(classifyId({ models: [], multi: true }, { name: null, models: [], forms: ['Reldo', 'Reldo'] })).toBe('transforms');
        expect(classifyId({ models: [], multi: true }, { name: null, models: [] })).toBe('unnamed');
        // No models on either side say nothing about being the same NPC
        expect(classifyId({ name: 'Ghost', models: [] }, { name: 'Spirit', models: [] })).toBe('other');
    });
});

describe('a placement', () => {
    const facts = {
        idClass: 'same' as const,
        name435: 'man',
        walkable: true,
        handSpawnNear: false,
        handSpawnAnywhere: false,
        placementsOfType: 40,
    };

    it('is imported when nothing speaks against it', () => {
        expect(exclusionOf(facts)).toBeNull();
    });

    it('is left out for an id that is another NPC in 435, never imported blind', () => {
        expect(exclusionOf({ ...facts, idClass: 'other' })).toEqual({ reason: 'id', idClass: 'other' });
        expect(exclusionOf({ ...facts, idClass: 'unnamed' })).toEqual({ reason: 'id', idClass: 'unnamed' });
    });

    it('gives way to a hand-placed spawn: the same NPC near, or a person we place anywhere', () => {
        expect(exclusionOf({ ...facts, handSpawnNear: true })).toEqual({ reason: 'near-hand-spawn' });
        expect(exclusionOf({ ...facts, handSpawnAnywhere: true, placementsOfType: 1 })).toEqual({ reason: 'cast' });
        // A crowd (men, guards) placed by hand somewhere still gets 2004scape's others
        expect(exclusionOf({ ...facts, handSpawnAnywhere: true })).toBeNull();
    });

    it('is left out where content spawns the NPC itself, saying which', () => {
        expect(exclusionOf({ ...facts, leftToContent: 'a quest' })).toEqual({ reason: 'content', content: 'a quest' });
    });

    it('is left out in an area held for a decision, saying why', () => {
        expect(exclusionOf({ ...facts, held: 'waiting' })).toEqual({ reason: 'held', why: 'waiting' });
    });

    it('is left out where the game had dropped it by 2006, saying which source says so', () => {
        expect(exclusionOf({ ...facts, goneBy2006: 'the wiki' })).toEqual({ reason: 'era', source: 'the wiki' });
        expect(exclusionOf({ ...facts, misplaced: 'tip.it' })).toEqual({ reason: 'misplaced', source: 'tip.it' });
    });

    it('is left out on a tile no one can stand on, but a fishing spot or a duck on water is not', () => {
        expect(exclusionOf({ ...facts, walkable: false })).toEqual({ reason: 'unwalkable' });
        expect(exclusionOf({ ...facts, walkable: false, name435: 'fishing spot' })).toBeNull();
        expect(exclusionOf({ ...facts, walkable: false, name435: 'duck' })).toBeNull();
    });
});

describe("an NPC's wander range", () => {
    it("is 2004scape's, 5 when unset, and none for a type that may not move", () => {
        expect(wanderOf({ wanderrange: '27' })).toBe(27);
        expect(wanderOf({})).toBe(5);
        expect(wanderOf({ moverestrict: 'nomove' })).toBe(0);
        expect(wanderOf({ moverestrict: 'nomove', wanderrange: '3' })).toBe(0);
        expect(wanderOf({ name: 'Fishing spot' })).toBe(0);
    });
});

describe("the desert's goats of 18 October 2006", () => {
    it('stand in five herds, each with a billy goat, Nardah with two', () => {
        const goats = ADDED_BY_2006.filter(({ id }) => id >= 4930 && id <= 4935);
        const herds = new Map<string, number[]>();
        for (const { id, source } of goats) {
            herds.set(source, [...(herds.get(source) ?? []), id]);
        }
        expect([...herds.values()].map(ids => [ids.length, ids.filter(id => id === 4932 || id === 4935).length])).toEqual([
            [7, 1],
            [5, 1],
            [5, 1],
            [6, 1],
            [7, 2],
        ]);
        expect(goats.every(({ wander }) => wander === 5)).toBe(true);
    });
});

describe('a placement the game moved by 2006', () => {
    it('goes where the game had it, saying which source says so; any other stays', () => {
        const urhney = placedBy2006({ id: 458, x: 3235, y: 3153, level: 0 });
        expect(urhney).toMatchObject({ x: 3147, y: 3175, level: 0 });
        expect(urhney.movedBy).toMatch(/Restless Ghost/);
        expect(placedBy2006({ id: 458, x: 3000, y: 3000, level: 0 })).toEqual({ id: 458, x: 3000, y: 3000, level: 0 });
        // A rework's own NPC in place of 2004scape's, which it was
        expect(placedBy2006({ id: 296, x: 2958, y: 3511, level: 0 })).toMatchObject({ id: 4493, was: 296, x: 2957, y: 3513 });
        // A giant of another look on the same tile, and the source's own where no recording passes
        const giant = { id: 110, x: 2664, y: 9482, level: 0 };
        expect(placedBy2006(giant)).toMatchObject({ ...giant, id: 1584, was: 110 });
        const unseen = { id: 110, x: 3046, y: 10341, level: 0 };
        expect(placedBy2006(unseen)).toEqual(unseen);
        // Stopped wandering: a new tile, and the source's wander
        expect(placedBy2006({ id: 286, x: 3110, y: 3367, level: 2 })).toMatchObject({ id: 286, x: 3111, y: 3367, wander: 0 });
        // Where she was, turned to the lectern
        expect(placedBy2006({ id: 3326, x: 3256, y: 3481, level: 0 })).toMatchObject({ id: 3326, x: 3256, y: 3481, face: 'NORTH' });
        // Where he was, wandering over all the ground he was recorded on, with what is unproven about it said
        const oldMan = placedBy2006({ id: 2024, x: 3565, y: 3288, level: 0 });
        expect(oldMan).toMatchObject({ id: 2024, x: 3565, y: 3288, unverified: expect.stringMatching(/^UNVERIFIED \(NS-76\)/) });
        const reach = {
            west: oldMan.x - oldMan.wander!,
            east: oldMan.x + oldMan.wander!,
            south: oldMan.y - oldMan.wander!,
            north: oldMan.y + oldMan.wander!,
        };
        expect(reach.west <= 3553 && reach.east >= 3577 && reach.south <= 3275 && reach.north >= 3298).toBe(true);
    });
});

describe('those who never take a step', () => {
    it('have no range to stroll in, wherever the import has put them', () => {
        const { ids } = JSON.parse(readFileSync('data/config/npc-registry.json', 'utf8')) as { ids: Record<string, number> };
        const folder = 'data/config/npc-spawns/imported';
        const theirs = readdirSync(folder)
            .flatMap(file => JSON.parse(readFileSync(join(folder, file), 'utf8')) as { npc: string; movement_radius: number }[])
            .filter(({ npc }) => STANDS_STILL.has(ids[npc]));
        expect(theirs.length).toBeGreaterThan(200);
        expect(theirs.filter(({ movement_radius }) => movement_radius > 0)).toEqual([]);
    });
});
