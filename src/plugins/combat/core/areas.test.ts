import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import * as table from '../../../../data/config/combat-areas.json';
import { WILDERNESS_AREAS, decodeCoord, inMultiwayArea, inWilderness, multiwayAreas, wildernessLevel } from './areas';

describe('combat areas', () => {
    it('decodes the map-square coordinate form', () => {
        expect(decodeCoord('0_46_55_0_0')).toEqual({ level: 0, x: 2944, y: 3520 });
        expect(decodeCoord('3_52_99_63_63')).toEqual({ level: 3, x: 3391, y: 6399 });
    });

    it('steps the wilderness level up every eight tiles from the southern edge', () => {
        expect(wildernessLevel(new Position(3093, 3519, 0))).toBe(0);
        expect(wildernessLevel(new Position(3093, 3520, 0))).toBe(1);
        expect(wildernessLevel(new Position(3093, 3527, 0))).toBe(1);
        expect(wildernessLevel(new Position(3093, 3528, 0))).toBe(2);
        expect(wildernessLevel(new Position(3093, 3560, 0))).toBe(6);
        expect(wildernessLevel(new Position(3222, 3218, 0))).toBe(0);
    });

    it('knows the Edgeville dungeon wilderness on its own baseline', () => {
        expect(wildernessLevel(new Position(3100, 9920, 0))).toBe(1);
        expect(wildernessLevel(new Position(3100, 9935, 0))).toBe(2);
    });

    it('gives the area hooks the same Wilderness, at every corner and a tile outside it', () => {
        for (const { x, y, w, h } of WILDERNESS_AREAS) {
            for (const level of [0, 1, 2, 3]) {
                for (const tileX of [x - 1, x, x + w - 1, x + w]) {
                    for (const tileY of [y - 1, y, y + h - 1, y + h]) {
                        const tile = new Position(tileX, tileY, level);
                        expect(WILDERNESS_AREAS.some(area => areaContains(area, tile))).toBe(inWilderness(tile));
                    }
                }
            }
        }
    });

    it('gives the area hooks the same multi-way areas, in few pieces and none twice', () => {
        const areas = multiwayAreas();
        const zones = table.multiway.flatMap(area => area.zones.map(decodeCoord));
        const holding = ({ level, x, y }: { level: number; x: number; y: number }) =>
            areas.filter(area => areaContains(area, new Position(x, y, level))).length;
        expect(zones.filter(zone => holding(zone) !== 1)).toEqual([]);
        // As many tiles as the zones have, so nothing else is in them
        const distinct = new Set(zones.map(({ level, x, y }) => `${level}_${x >> 3}_${y >> 3}`)).size;
        expect(areas.reduce((tiles, { w, h }) => tiles + w * h, 0)).toBe(distinct * 64);
        expect(areas.length).toBeLessThan(100);
    });

    it('marks multi-way zones eight tiles on a side', () => {
        // The wilderness agility course zone 0_46_61_40_8 spans x 2984..2991, y 3912..3919
        expect(inMultiwayArea(new Position(2984, 3912, 0))).toBe(true);
        expect(inMultiwayArea(new Position(2991, 3919, 0))).toBe(true);
        expect(inMultiwayArea(new Position(2983, 3912, 0))).toBe(false);
        expect(inMultiwayArea(new Position(2984, 3912, 1))).toBe(false);
        expect(inMultiwayArea(new Position(3222, 3218, 0))).toBe(false);
    });

    // Lost City 377's triggers (wilderness_zone_triggers.rs2) cover map rows 55 to 61 above ground
    it.each([
        ['south', [3100, 3520, 0], 1, [3100, 3519, 0]],
        ['north', [3100, 3967, 0], 56, [3100, 3968, 0]],
        ['west', [2944, 3700, 0], 23, [2943, 3700, 0]],
        ['east', [3391, 3700, 0], 23, [3392, 3700, 0]],
        ['south, a floor up', [3100, 3520, 3], 1, [3100, 3519, 3]],
        ['north, a floor up', [3100, 3967, 3], 56, [3100, 3968, 3]],
        ["Edgeville dungeon's south", [3115, 9920, 0], 1, [3115, 9919, 0]],
        ["Edgeville dungeon's west", [2944, 9980, 0], 8, [2943, 9980, 0]],
        ["Edgeville dungeon's east", [3391, 9980, 0], 8, [3392, 9980, 0]],
        ["Edgeville dungeon's floor", [3115, 9980, 0], 8, [3115, 9980, 1]],
    ])('has the Wilderness end on its %s side', (_, [x, y, floor], level, [outX, outY, outFloor]) => {
        expect(wildernessLevel(new Position(x, y, floor))).toBe(level);
        expect(wildernessLevel(new Position(outX, outY, outFloor))).toBe(0);
    });

    it.each([
        ['the Abyss', 3014, 4826, 0],
        ["the Rogues' Den", 3042, 4972, 1],
        ["the Rogues' Den maze", 2956, 5008, 1],
        ["Sergeant Damien's drill camp", 3163, 4818, 0],
        ["the big snake's cave", 3021, 5488, 0],
        ["the God Wars Dungeon's last column", 2943, 5311, 2],
        ['the hole that leads to it', 2907, 3740, 0],
    ])('leaves %s out of it', (_, x, y, floor) => {
        expect(wildernessLevel(new Position(x, y, floor))).toBe(0);
    });
});
