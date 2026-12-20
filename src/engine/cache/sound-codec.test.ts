import { Js5Store } from './js5';
import { soundFileProblem } from './sound-codec';

describe('sound effects as the 435 client reads them', () => {
    it("reads every one of the 435's 3,239 sounds to its last byte", () => {
        const store = Js5Store.open('cache');
        const ids = [...store.referenceTable(4).groups.keys()];
        expect(ids.length).toBe(3239);
        const problems = ids.map(id => [id, soundFileProblem(store.groupFiles(4, id).get(0)!)]).filter(([, problem]) => problem !== null);
        expect(problems).toEqual([]);
    });

    it('says so when a sound is cut short or goes on past its end', () => {
        const store = Js5Store.open('cache');
        const sound = store.groupFiles(4, 71).get(0)!;
        expect(soundFileProblem(sound.subarray(0, sound.length - 3))).toMatch(/^it is cut short: the file ends at byte/);
        expect(soundFileProblem(Buffer.concat([sound, Buffer.from([0])]))).toBe(`it ends at byte ${sound.length} of ${sound.length + 1}`);
        // No instrument and no loop
        expect(soundFileProblem(Buffer.alloc(14))).toBeNull();
    });
});
