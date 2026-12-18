import { KindRegistry } from './kind-registries';

describe("the cache kinds' registries", () => {
    it("name a 435 one by number and a mod's by key", () => {
        const models = new KindRegistry('models');
        expect(models.resolve('rs:model/1234')).toBe(1234);
        expect(models.resolve('gwd:general_graardor')).toBeUndefined();
        const id = models.assign('gwd:general_graardor');
        expect(models.resolve('gwd:general_graardor')).toBe(id);
    });

    it('give a new key the lowest number past the 435s that no key holds, and a known key its own', () => {
        const frames = new KindRegistry('frames');
        expect(frames.assign('gwd:general_graardor')).toBe(1341);
        expect(frames.assign('gwd:general_graardor')).toBe(1341);
        // A number given before (a mod registered when numbers were its source's) is held; the gap below it is not
        frames.seed('gwd:bandos_followers', 1345);
        expect(frames.assign('other:a')).toBe(1342);
        expect(frames.assign('other:b')).toBe(1343);
        expect(frames.assign('other:c')).toBe(1344);
        expect(frames.assign('other:d')).toBe(1346);
    });

    it('skip the numbers held elsewhere, and stop where the wire does', () => {
        const varps = new KindRegistry('varps');
        varps.holdElsewhere(id => id === 911);
        expect(varps.assign('mod:first')).toBe(912);
        for (let id = 913; id < 2000; id++) {
            varps.seed(`mod:filler_${id}`, id);
        }
        expect(() => varps.assign('mod:one_too_many')).toThrow(/the 435 client keeps 2000 varps/);
    });
});
