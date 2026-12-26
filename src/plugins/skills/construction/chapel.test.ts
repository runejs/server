import { offeringXp } from './chapel.plugin';

jest.mock('@engine/world/instances', () => ({ WorldInstance: jest.fn() }));
jest.mock('@engine/world/map/composed-map', () => ({ ComposedMap: jest.fn(), LEVELS: 4, PIECE: 8 }));

describe("bones offered on a chapel's altar", () => {
    const DRAGON_BONES = 72;

    it.each([
        ['an oak altar', 100, [72, 108, 144]],
        ['a cloth altar', 125, [90, 126, 162]],
        ['a gilded altar', 250, [180, 216, 252]],
    ])('give as much on %s as the manual says, with no burner lit, one and both', (_, altar, xp) => {
        expect([0, 1, 2].map(lit => offeringXp(DRAGON_BONES, altar, lit))).toEqual(xp);
    });
});
