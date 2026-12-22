import { Filestore } from '@runejs/filestore';
import { gameId } from '@engine/config/item-keys';
import { statRandomOdds } from '@engine/world/skill-util/stat-random';
import { SHELLS } from './shells-and-limestone.plugin';

describe('the shells', () => {
    const { itemStore } = new Filestore('cache', { xteas: {} }).configStore;
    const name = (key: string) => itemStore.getItem(gameId(key))?.name ?? '';

    it('are all nine, each making a snelm of its own', () => {
        expect(SHELLS.map(({ shell }) => gameId(shell))).toEqual([3345, 3347, 3349, 3351, 3353, 3355, 3357, 3359, 3361]);
        expect(SHELLS.map(({ snelm }) => gameId(snelm))).toEqual([3327, 3329, 3331, 3333, 3335, 3337, 3339, 3341, 3343]);
        expect(SHELLS.filter(({ shell, snelm }) => !/shell/i.test(name(shell)) || !/snelm/i.test(name(snelm)))).toEqual([]);
    });
});

describe("limestone's odds", () => {
    it('fail a third of the time at level 12, a little at 39 and never at 40', () => {
        expect(statRandomOdds(12, 136, 440) / 256).toBeCloseTo(2 / 3, 1);
        expect(statRandomOdds(39, 136, 440)).toBeLessThan(256);
        expect(statRandomOdds(40, 136, 440)).toBeGreaterThanOrEqual(256);
    });
});
