import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ItemRegistry, NATIVE_ITEM_COUNT } from './item-registry';
import { LiveRegistry, hoursSincePull, settleLiveNumbers } from './live-registry';

const FIRST = NATIVE_ITEM_COUNT;
const data = (ids: Record<string, number>) => ({ next_id: FIRST, versions: { items: 5 }, hash: { items: 'abc' }, ids });

describe("a registry's live layer", () => {
    it('leaves alone a live number no committed key holds, and a live key the registry has folded at the same number', () => {
        const registry = new ItemRegistry(data({ 'rs:folded': FIRST }), { readonly: true });
        const layer = LiveRegistry.inMemory();
        const live = new Map([
            [FIRST, 'rs:folded'],
            [FIRST + 3, 'rs:added_live'],
        ]);
        expect(settleLiveNumbers(registry, live, layer)).toEqual([]);
        expect(registry.idOf('rs:folded')).toBe(FIRST);
        expect(layer.moves).toEqual({});
    });

    it('on the deployed server, moves a committed key off a live number, records the move, and saves nothing', () => {
        // A new static item committed at FIRST + 1 while the server gave FIRST + 1 to an item added live
        const registry = new ItemRegistry(data({ 'rs:committed': FIRST + 1 }), { readonly: true });
        const layer = LiveRegistry.inMemory();
        const live = new Map([[FIRST + 1, 'rs:added_live']]);
        expect(settleLiveNumbers(registry, live, layer)).toEqual(['rs:committed']);
        // The lowest number neither side holds
        expect(registry.idOf('rs:committed')).toBe(FIRST);
        expect(layer.moves).toEqual({ 'rs:committed': FIRST });
        expect(registry.dirty).toBe(false);
        // The next boot applies the recorded move before anything else
        const again = new ItemRegistry(data({ 'rs:committed': FIRST + 1 }), { readonly: true });
        expect(settleLiveNumbers(again, live, layer)).toEqual([]);
        expect(again.idOf('rs:committed')).toBe(FIRST);
    });

    it("folds the deployed server's moves into a writable registry, once, and gives nothing else a held number", () => {
        const layer = LiveRegistry.inMemory({ moves: { 'rs:committed': FIRST }, builds: {} });
        const live = new Map([[FIRST + 1, 'rs:added_live']]);
        const writable = new ItemRegistry(data({ 'rs:committed': FIRST + 1 }));
        settleLiveNumbers(writable, live, layer);
        expect(writable.idOf('rs:committed')).toBe(FIRST);
        expect(writable.dirty).toBe(true);
        // A writable build records no move of its own beside the canon: what it saves is the record
        expect(layer.moves).toEqual({ 'rs:committed': FIRST });
        // Saved and loaded again: nothing moves, nothing changes
        const folded = new ItemRegistry(writable.toJSON());
        settleLiveNumbers(folded, live, layer);
        expect(folded.dirty).toBe(false);
        expect(folded.toJSON()).toEqual(writable.toJSON());
        // A new key skips the live number
        folded.holdElsewhere(id => live.has(id));
        expect(folded.assign('rs:new')).toBe(FIRST + 2);
    });

    it('says how long ago the canon was pulled here, or that it never was', () => {
        const root = mkdtempSync(join(tmpdir(), 'runejs-canon-'));
        try {
            expect(hoursSincePull(root)).toBeNull();
            writeFileSync(join(root, '.pulled'), '');
            const now = Date.now();
            utimesSync(join(root, '.pulled'), new Date(now - 30 * 3_600_000), new Date(now - 30 * 3_600_000));
            expect(Math.round(hoursSincePull(root, now)!)).toBe(30);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });
});
