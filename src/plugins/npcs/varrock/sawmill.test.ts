import { PLANK_TYPES } from './sawmill.constants';

describe('the sawmill', () => {
    it("charges the prices the 435's screen shows", () => {
        expect(PLANK_TYPES.map(type => [type.plank, type.price])).toEqual([
            ['rs:plank', 100],
            ['rs:oak_plank', 250],
            ['rs:teak_plank', 500],
            ['rs:mahogany_plank', 1500],
        ]);
    });

    it('gives every wood its own five buttons', () => {
        const buttons = PLANK_TYPES.flatMap(type => type.buttons);
        expect(new Set(buttons).size).toBe(20);
    });
});
