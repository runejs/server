import { findOn } from './tindel-marchant.plugin';

describe('what Tindel Marchant finds', () => {
    const rolls = Array.from({ length: 100 }, (_, i) => i + 1);
    const counted = (rusty: string): Record<string, number> => {
        const counts: Record<string, number> = {};
        for (const roll of rolls) {
            const found = findOn(rusty, roll);
            const name = typeof found === 'string' ? found : found.item;
            counts[name] = (counts[name] ?? 0) + 1;
        }
        return counts;
    };

    it('is a weapon but for two rolls in a hundred, one an antique and one nothing', () => {
        for (const rusty of ['rs:rusty_sword', 'rs:rusty_scimitar']) {
            expect(counted(rusty)).toMatchObject({ antique: 1, nothing: 1 });
        }
        expect(counted('rs:rusty_sword')).toMatchObject({ 'rs:iron_longsword': 37, 'rs:mithril_longsword': 1 });
        expect(counted('rs:rusty_scimitar')).toMatchObject({ 'rs:iron_scimitar': 57, 'rs:mithril_scimitar': 2 });
    });
});
