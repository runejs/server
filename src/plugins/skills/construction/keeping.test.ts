import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { ItemContainer } from '@engine/world/items/item-container';
import { type Line, STORES, isKept, move, storeOf } from './keeping';
import { type OwnedRoom, keepsAnything } from './owned-house';
import { piecesOf } from './rooms';

// Every one of these is an item of its own in the pack, none in a stack
jest.mock('@engine/config/config-handler', () => ({
    findItem: (itemId: number) => ({ gameId: itemId, stackable: false, bankNoteId: null }),
}));

describe('what a costume room keeps', () => {
    let pack: ItemContainer;
    let player: Player;
    let room: OwnedRoom;
    const has = (...keys: string[]): boolean[] => keys.map(key => pack.has(gameId(key)));
    const give = (...keys: string[]): void => keys.forEach(key => void pack.add(gameId(key)));
    const line = (spot: string, key: string): Line =>
        storeOf(room, spot)!
            .listings.flatMap(({ lines }) => lines)
            .find(one => one.key === key)!;
    const MYSTIC = ['rs:mystic_hat', 'rs:mystic_robe_top', 'rs:mystic_robe_bottom', 'rs:mystic_gloves', 'rs:mystic_boots'];

    beforeEach(() => {
        pack = new ItemContainer(28);
        player = { inventory: pack, giveItem: (key: string) => pack.add(gameId(key)) !== null } as unknown as Player;
        const pieces = { magic_wardrobe: 'oak_wardrobe', cape_rack: 'teak_cape_rack', treasure_chest: 'teak_treasure_chest' };
        room = { kind: 'costume_room', x: 0, y: 0, level: 0, turn: 0, pieces };
    });

    it('has a store for every piece of its furniture', () => {
        for (const [spot, stores] of Object.entries(STORES)) {
            expect([spot, stores.length]).toEqual([spot, piecesOf('costume_room', spot).length]);
        }
    });

    it('fits its screen, and is of items the game has, each in one place', () => {
        const listings = Object.values(STORES).flatMap(stores => stores.flatMap(store => store.listings));
        for (const { lines } of listings) {
            expect(lines.length).toBeLessThanOrEqual(30);
        }
        const lines = new Set(listings.flatMap(listing => listing.lines));
        const lead = new Map<number, Line>();
        for (const one of lines) {
            for (const whole of one.wholes) {
                const ids = whole.map(item => gameId(item));
                expect(new Set(ids).size).toBe(ids.length);
                expect(lead.get(ids[0]) ?? one).toBe(one);
                lead.set(ids[0], one);
            }
        }
    });

    it('takes a set only whole, and gives all of it back', () => {
        const robes = line('magic_wardrobe', 'mystic');
        give(...MYSTIC.slice(1));
        move(player, room, 'magic_wardrobe', robes);
        expect(keepsAnything(room)).toBe(false);
        give(MYSTIC[0]);
        move(player, room, 'magic_wardrobe', robes);
        expect(has(...MYSTIC)).toEqual([false, false, false, false, false]);
        expect(isKept(room, 'magic_wardrobe', robes)).toBe(true);
        expect([keepsAnything(room, 'magic_wardrobe'), keepsAnything(room, 'cape_rack')]).toEqual([true, false]);
        move(player, room, 'magic_wardrobe', robes);
        expect(has(...MYSTIC)).toEqual([true, true, true, true, true]);
        expect(keepsAnything(room)).toBe(false);
    });

    it('gives nothing back into a pack without the room for all of it', () => {
        const robes = line('magic_wardrobe', 'mystic');
        give(...MYSTIC);
        move(player, room, 'magic_wardrobe', robes);
        for (let more = 0; more < 24; more++) {
            give('rs:bucket');
        }
        move(player, room, 'magic_wardrobe', robes);
        expect(isKept(room, 'magic_wardrobe', robes)).toBe(true);
        expect(pack.getOpenSlotCount()).toBe(4);
    });

    it('is full at as many sets as the piece holds; a rack counts only the capes of accomplishment', () => {
        give(...MYSTIC, 'rs:splitbark_helm', 'rs:splitbark_body', 'rs:splitbark_legs', 'rs:splitbark_gauntlets', 'rs:splitbark_greaves');
        move(player, room, 'magic_wardrobe', line('magic_wardrobe', 'mystic'));
        move(player, room, 'magic_wardrobe', line('magic_wardrobe', 'splitbark'));
        expect(isKept(room, 'magic_wardrobe', line('magic_wardrobe', 'splitbark'))).toBe(false);
        give('rs:cooking_cape', 'rs:cooking_hood', 'rs:fishing_cape_t', 'rs:fishing_hood', 'rs:team_7_cape', 'rs:fire_cape');
        for (const cape of ['cooking_cape', 'fishing_cape', 'wilderness_cape', 'fire_cape']) {
            move(player, room, 'cape_rack', line('cape_rack', cape));
        }
        expect(room.kept!.cape_rack).toEqual({
            cooking_cape: ['rs:cooking_cape', 'rs:cooking_hood'],
            wilderness_cape: ['rs:team_7_cape'],
            fire_cape: ['rs:fire_cape'],
        });
        expect(has('rs:fishing_cape_t', 'rs:fishing_hood')).toEqual([true, true]);
    });

    it('shows a chest the treasures up to its own level, and an oak rack no cape of accomplishment', () => {
        expect(storeOf(room, 'treasure_chest')!.listings).toHaveLength(2);
        room.pieces.cape_rack = 'oak_cape_rack';
        expect(line('cape_rack', 'cooking_cape')).toBeUndefined();
    });
});
