import { Position } from '@engine/world/position';
import { decodeCoord, inMultiwayArea, wildernessLevel } from './areas';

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

    it('marks multi-way zones eight tiles on a side', () => {
        // The wilderness agility course zone 0_46_61_40_8 spans x 2984..2991, y 3912..3919
        expect(inMultiwayArea(new Position(2984, 3912, 0))).toBe(true);
        expect(inMultiwayArea(new Position(2991, 3919, 0))).toBe(true);
        expect(inMultiwayArea(new Position(2983, 3912, 0))).toBe(false);
        expect(inMultiwayArea(new Position(2984, 3912, 1))).toBe(false);
        expect(inMultiwayArea(new Position(3222, 3218, 0))).toBe(false);
    });
});
