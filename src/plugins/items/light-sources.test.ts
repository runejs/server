import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { LIGHT_SOURCES, brightnessOf, lightsOn, putOut } from './light-sources';

const holder = (inventory: string[], equipment: string[] = []) => {
    const items = inventory.map(key => ({ itemId: gameId(key), amount: 1 }));
    return {
        inventory: { items, set: (slot: number, item: { itemId: number; amount: number }) => (items[slot] = item) },
        equipment: { items: [null, ...equipment.map(key => ({ itemId: gameId(key), amount: 1 }))] },
    } as unknown as Player;
};

describe('light sources', () => {
    it("have the levels of Jagex's table", () => {
        const levels = Object.fromEntries(LIGHT_SOURCES.map(({ unlit, level }) => [unlit, level]));
        expect(levels).toMatchObject({
            'rs:unlit_torch': 1,
            'rs:candle': 1,
            'rs:candle_lantern': 4,
            'rs:oil_lamps': 12,
            'rs:oil_lantern': 26,
            'rs:harpie_bug_lanterns': 33,
            'rs:bullseye_lantern:4548': 49,
            'rs:mining_helmet:5014': 65,
        });
    });

    it('add up, worn or carried, and count for nothing unlit', () => {
        expect(brightnessOf(holder(['rs:candle', 'rs:bullseye_lantern:4548']))).toBe(0);
        expect(brightnessOf(holder(['rs:lit_candle', 'rs:lit_candle']))).toBe(2);
        expect(brightnessOf(holder(['rs:lit_torch'], ['rs:mining_helmet']))).toBe(3);
        expect(brightnessOf(holder(['rs:lit_bug_lantern']))).toBe(0);
    });

    it('go out by kind: the bare flames at the mud, a bullseye lantern neither there nor in water', () => {
        const player = holder(['rs:lit_candle', 'rs:bullseye_lantern:4550', 'rs:oil_lantern:4539']);
        expect(putOut(player, ({ open }) => open).map(({ called }) => called)).toEqual(['candle']);
        expect(putOut(player, ({ doused }) => doused)).toHaveLength(1);
        expect(lightsOn(player).map(({ lit }) => lit)).toEqual(['rs:bullseye_lantern:4550']);
    });
});
