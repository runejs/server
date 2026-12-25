import { gameId } from '@engine/config/item-keys';
import { Filestore } from '@runejs/filestore';
import { type Bin, type Contents, ROTS, binOf, bins, hasRotted, looksOfBin, open, putInto, shut, takeOut, takesMore } from './bins';
import { type Farm, hasten } from './farm';
import { CANS, SHELVES, type Shed, countOf, kept, puts, roomFor, takesOut } from './shed';

const BIN = 'rs:object/7836';
const MINUTE = 60_000;
const farm = (): Farm => ({ early: 0, patches: {} });

describe('a compost bin', () => {
    const { objectStore } = new Filestore('cache', { xteas: {} }).configStore;
    const looks = (bin: Bin | undefined) => objectStore.getObject(objectStore.getObject(7836)!.configChangeDest![looksOfBin(bin)])!;

    const filled = (items: string[]): Contents => {
        const mine = farm();
        items.forEach(item => putInto(mine, BIN, item));
        return binOf(mine, BIN)!.contents;
    };

    it('hangs on its own varbit, and takes things that there are', () => {
        for (const [object, varbit] of bins) {
            expect(objectStore.getObject(Number(object.split('/')[1]))!.varbitId).toBe(varbit);
        }
        expect(ROTS.filter(item => !(gameId(item) > 0))).toEqual([]);
        expect(new Set(ROTS).size).toBe(ROTS.length);
    });

    it("makes what Jagex's two examples say", () => {
        const some = (item: string, amount: number): string[] => Array.from({ length: amount }, () => item);
        expect(filled([...some('rs:watermelon', 5), ...some('rs:pineapple', 10)])).toBe('supercompost');
        expect(filled([...some('rs:watermelon', 4), ...some('rs:pineapple', 10), 'rs:weeds'])).toBe('compost');
        expect(filled(some('rs:tomato', 15))).toBe('tomatoes');
        expect(filled([...some('rs:tomato', 14), 'rs:watermelon'])).toBe('compost');
    });

    it.each<[Contents, string]>([
        ['compost', 'rs:weeds'],
        ['supercompost', 'rs:watermelon'],
        ['tomatoes', 'rs:tomato'],
    ])('is filled, shut, opened and emptied of %s, and offers what it should', (contents, item) => {
        const mine = farm();
        for (let amount = 1; amount <= 15; amount++) {
            expect(takesMore(binOf(mine, BIN))).toBe(true);
            putInto(mine, BIN, item);
            expect([amount, looks(binOf(mine, BIN)).options?.includes('Close') ?? false]).toEqual([amount, amount === 15]);
        }
        expect(takesMore(binOf(mine, BIN))).toBe(false);
        shut(mine, BIN, 0, () => 0.5);
        expect(looks(binOf(mine, BIN)).options).toContain('Open');
        expect([44, 45].map(minutes => hasRotted(binOf(mine, BIN)!, minutes * MINUTE))).toEqual([false, true]);
        hasten(mine, 45);
        expect(hasRotted(binOf(mine, BIN)!, 0)).toBe(true);
        open(mine, BIN);
        for (let left = 15; left > 0; left--) {
            expect(binOf(mine, BIN)).toMatchObject({ contents, amount: left });
            expect(looks(binOf(mine, BIN)).name).toBe('Compost Bin');
            expect(looks(binOf(mine, BIN)).options?.includes('Take-tomato') ?? false).toBe(contents === 'tomatoes');
            takeOut(mine, BIN);
        }
        expect(looksOfBin(binOf(mine, BIN))).toBe(0);
    });

    it('looks as recorded: 47 full, 95 shut, 62 opened', () => {
        const bin: Bin = { contents: 'supercompost', amount: 15 };
        expect([bin, { ...bin, rotsUntil: 1 }, { ...bin, isOpened: true as const }].map(looksOfBin)).toEqual([47, 95, 62]);
    });
});

describe("the leprechauns' shed", () => {
    const { varbitStore } = new Filestore('cache', { xteas: {} }).configStore;

    it('counts what fits its varbits', () => {
        for (const { varbit, most, items } of Object.values(SHELVES)) {
            const { leastSignificantBit, mostSignificantBit } = varbitStore.getVarbit(varbit)!;
            const highest = 2 ** (mostSignificantBit - leastSignificantBit + 1) - 1;
            expect(highest).toBeGreaterThanOrEqual(varbit === SHELVES.can.varbit ? items.length : most);
            expect(items.every(item => gameId(item) > 0)).toBe(true);
        }
    });

    it('keeps a can with its water, and one of each tool', () => {
        const shed: Shed = {};
        puts(shed, CANS[5], 1);
        expect([kept(shed, 'can'), countOf(shed, 'can'), roomFor(shed, 'can')]).toEqual([{ item: 'rs:watering_can_5', amount: 1 }, 6, 0]);
        takesOut(shed, 'can', 1);
        expect(kept(shed, 'can')).toBeUndefined();
        puts(shed, 'rs:magic_secateurs', 1);
        expect([kept(shed, 'secateurs')?.item, roomFor(shed, 'secateurs')]).toEqual(['rs:magic_secateurs', 0]);
    });

    it('keeps 31 buckets and 255 of a compost', () => {
        const shed: Shed = {};
        puts(shed, 'rs:bucket', 30);
        puts(shed, 'rs:super_compost', 255);
        expect([roomFor(shed, 'buckets'), roomFor(shed, 'supercompost'), roomFor(shed, 'compost')]).toEqual([1, 0, 255]);
        takesOut(shed, 'buckets', 28);
        expect(countOf(shed, 'buckets')).toBe(2);
    });
});
