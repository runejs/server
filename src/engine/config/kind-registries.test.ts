import { KindRegistry } from './kind-registries';

describe("the cache kinds' registries", () => {
    it("name a 435 one by number and a mod's by key", () => {
        const models = new KindRegistry('models');
        expect(models.resolve('rs:model/1234')).toBe(1234);
        expect(models.resolve('gwd:general_graardor')).toBeUndefined();
        expect(models.assignKeeping('gwd:general_graardor', 27660)).toBe(27660);
        expect(models.resolve('gwd:general_graardor')).toBe(27660);
    });

    it("keep a source's number where it is free, and give the next one where it is not", () => {
        const frames = new KindRegistry('frames');
        // GWD's frame group 1124 is one of the 435's: it takes the counter's next instead
        expect(frames.assignKeeping('gwd:general_graardor', 1124)).toBe(1341);
        expect(frames.assignKeeping('gwd:general_graardor', 1124)).toBe(1341);
        expect(frames.assignKeeping('gwd:bandos_followers', 2000)).toBe(2000);
        expect(frames.assignKeeping('other:frames', 2000)).toBe(2001);
        expect(frames.assignKeeping('other:unnumbered', undefined)).toBe(2002);
    });

    it('number the keepers first, so a clash never takes a number another key brings', () => {
        const models = new KindRegistry('models');
        // The ork's 16314 is one of the 435's; numbered first, it would take 28181, Steelwill's own
        models.assignAllKeepingKind([
            { key: 'gwd:ork', proposed: 16314 },
            { key: 'gwd:general_graardor', proposed: 28180 },
            { key: 'gwd:sergeant_steelwill', proposed: 28181 },
        ]);
        expect(models.idOf('gwd:general_graardor')).toBe(28180);
        expect(models.idOf('gwd:sergeant_steelwill')).toBe(28181);
        expect(models.idOf('gwd:ork')).toBe(28182);
    });
});
