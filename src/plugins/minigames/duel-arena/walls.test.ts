import { decodeCoord } from '@plugins/combat/core/areas';
import { lookoutNear } from './walls.plugin';

/** Lost City 377's own table (duelarena.enum, duel_arena_camera_coords), ring by ring, in its order. */
const LOST_CITY = [
    ['2_60', '17_60', '32_60', '32_51', '32_42', '17_42', '2_42', '2_51'],
    ['33_60', '48_60', '63_60', '63_51', '63_42', '48_42', '33_42', '33_51'],
    ['2_41', '17_41', '32_41', '32_32', '32_23', '17_23', '2_23', '2_32'],
    ['33_41', '48_41', '63_41', '63_32', '63_23', '48_23', '33_23', '33_32'],
    ['2_22', '17_22', '32_22', '32_13', '32_4', '17_4', '2_4', '2_13'],
    ['33_22', '48_22', '63_22', '63_13', '63_4', '48_4', '33_4', '33_13'],
].flat();

describe('the walls over the Duel Arena', () => {
    it.each(LOST_CITY)('has a lookout where Lost City has one: %s', tile => {
        const { x, y } = decodeCoord(`0_52_50_${tile}`);
        expect(lookoutNear({ x, y })).toMatchObject({ x, y });
    });

    it('takes the nearest, counted along the walkway, and says which way it lies from the ring', () => {
        const { x, y } = decodeCoord('0_52_50_32_48');
        expect(lookoutNear({ x, y })).toMatchObject({ ...{ x, y: y + 3 }, east: 1, north: 0 });
        const corner = decodeCoord('0_52_50_28_60');
        expect(lookoutNear(corner)).toMatchObject({ x: corner.x + 4, y: corner.y, east: 1, north: 1 });
    });
});
