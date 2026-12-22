import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { setItemExamines } from './examine-items';

describe('setting the item configs’ examines', () => {
    const dir = mkdtempSync(join(tmpdir(), 'examine-items-'));
    const file = join(dir, 'daggers.json');
    const ids: Record<string, number> = { 'rs:dagger': 1, 'rs:dagger:p': 2, 'rs:sword': 3 };
    const set = (config: object, texts: [number, string][]) => {
        writeFileSync(file, `${JSON.stringify(config, null, 4)}\n`);
        const done = setItemExamines(dir, key => ids[key], new Map(texts));
        return { done, now: JSON.parse(readFileSync(file, 'utf8')) };
    };

    afterAll(() => {
        rmSync(dir, { recursive: true, force: true });
    });

    it('gives an item and each of its variations its own, and leaves presets and strangers alone', () => {
        const { done, now } = set(
            {
                presets: { 'rs:blade': { examine: 'A preset.' } },
                'rs:dagger': { examine: 'Later.', variations: [{ suffix: 'p', examine: 'Later, poisoned.' }], weight: 1 },
                'dq:cup': { examine: "A quest's." },
            },
            [
                [1, 'Short but pointy.'],
                [2, 'The blade is "poisoned".'],
            ],
        );
        expect(done).toEqual({ set: 2, takenOut: 0 });
        expect(now['rs:dagger']).toEqual({
            examine: 'Short but pointy.',
            variations: [{ suffix: 'p', examine: 'The blade is "poisoned".' }],
            weight: 1,
        });
        expect([now.presets['rs:blade'].examine, now['dq:cup'].examine]).toEqual(['A preset.', "A quest's."]);
    });

    it('takes out one with no text, the last of its entry too', () => {
        const { done, now } = set({ 'rs:sword': { weight: 2, examine: 'Dark or twisted.' } }, []);
        expect(done).toEqual({ set: 0, takenOut: 1 });
        expect(now).toEqual({ 'rs:sword': { weight: 2 } });
    });
});
