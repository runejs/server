import { Js5Store } from './js5';
import { modelProblem } from './model-check';

describe('the model check', () => {
    it("passes every one of the 435's models", () => {
        const store = Js5Store.open('cache');
        const failing: string[] = [];
        let models = 0;
        for (const id of store.referenceTable(7).groups.keys()) {
            const problem = modelProblem(store.groupFiles(7, id).get(0)!);
            models++;
            if (problem) failing.push(`${id}: ${problem}`);
        }
        expect(models).toBeGreaterThan(19000);
        expect(failing).toEqual([]);
    });

    it('names a newer layout and a short file', () => {
        expect(modelProblem(Buffer.alloc(30, 0xff))).toMatch(/newer model layout/);
        expect(modelProblem(Buffer.alloc(4))).toMatch(/less than its footer/);
    });
});
