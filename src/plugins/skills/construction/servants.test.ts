import { findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Filestore } from '@runejs/filestore';
import type { OwnedRoom } from './owned-house';
import { MATERIALS, SERVANTS, forWhom, servantsRoom } from './servants';

jest.mock('@engine/config/config-handler', () => ({
    findNpc: (key: string) => ({
        gameId: (jest.requireActual('../../../../data/config/npc-registry.json').ids as Record<string, number>)[key],
    }),
}));

describe('the servants', () => {
    const bedroom = (x: number, bed?: string): OwnedRoom => ({ kind: 'bedroom', x, y: 1, level: 0, turn: 0, pieces: bed ? { bed } : {} });

    it('sleep in the second-best bedroom, and need one with a bed', () => {
        const [plain, best, bare] = [bedroom(0, 'wooden_bed'), bedroom(1, 'gilded_4_poster'), bedroom(2)];
        expect(servantsRoom({ rooms: [best, plain, bare] })).toBe(plain);
        expect(servantsRoom({ rooms: [best, bare] })).toBeUndefined();
        expect(servantsRoom({ rooms: [plain, bedroom(3, 'wooden_bed')] })).toBeDefined();
    });

    it("are each kept from the guild's rooms by the number the cache has for them", () => {
        const store = new Filestore('cache', { xteas: {} });
        for (const { npc, type } of SERVANTS) {
            const shell = store.configStore.npcStore.getNpc(findNpc(npc)!.gameId + 1)!;
            const seen = (value: number): number | undefined => shell.childrenIds?.[value];
            expect([npc, seen(0)]).toEqual([npc, findNpc(npc)!.gameId]);
            expect([npc, [undefined, -1, 65535].includes(seen(type))]).toEqual([npc, true]);
        }
    });

    it('cost more, carry more and are back sooner the better they are', () => {
        for (const [at, one] of SERVANTS.slice(1).entries()) {
            const before = SERVANTS[at];
            expect(one.wages).toBeGreaterThan(before.wages);
            expect(one.capacity).toBeGreaterThan(before.capacity);
            expect(one.tripTicks).toBeLessThan(before.tripTicks);
        }
    });

    it('call their employer sir or madam', () => {
        const to = (gender: number): Player => ({ appearance: { gender } }) as Player;
        expect(forWhom('Yes, {sir}? {Sir}!', to(0))).toBe('Yes, sir? Sir!');
        expect(forWhom('Yes, {sir}? {Sir}!', to(1))).toBe('Yes, madam? Madam!');
    });

    it('fetch things the game has', () => {
        expect(MATERIALS.map(([, item]) => gameId(item)).every(id => id > 0)).toBe(true);
    });
});
