import { objectIds } from '@engine/world/config/object-ids';
import { Filestore } from '@runejs/filestore';

/** Booths the bank plugin leaves alone, and why. */
const NOT_ITS_OWN: Record<number, string> = {
    3045: "Tutorial Island's, with the tutorial's own steps",
    12798: "Burgh de Rott's once a player has repaired it, in a quest that is not built (In Aid of the Myreque)",
};

describe('bank booths', () => {
    it('are all answered: every one the cache lets a player use', () => {
        const booths = new Filestore('cache', { xteas: {} }).configStore.objectStore
            .decodeObjectStore()
            .filter(
                object => object?.name?.toLowerCase() === 'bank booth' && object.options?.some(option => option?.toLowerCase() === 'use'),
            )
            .map(object => object.gameId);
        expect(booths.length).toBeGreaterThan(0);
        expect(booths.filter(id => !objectIds.bankBooth.includes(id) && !(id in NOT_ITS_OWN))).toEqual([]);
    });
});
