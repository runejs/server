import { Js5Store } from './js5';
import { frameFramemap, rewriteFrameFramemap, rewriteSequenceFrames } from './rewriters';
import { decodeSequenceFile, encodeSequenceFile } from './sequence-codec';

describe('the reference rewriters', () => {
    const store = Js5Store.open('cache');

    it('leave every 435 frame file byte for byte when nothing is renumbered, and change only its framemap when it is', () => {
        let frames = 0;
        const differing: string[] = [];
        for (const group of store.referenceTable(0).groups.keys()) {
            for (const [file, bytes] of store.groupFiles(0, group)) {
                frames++;
                const same = rewriteFrameFramemap(bytes, framemap => framemap);
                const moved = rewriteFrameFramemap(bytes, framemap => framemap + 1000);
                if (
                    !same.equals(bytes) ||
                    frameFramemap(moved) !== frameFramemap(bytes) + 1000 ||
                    !moved.subarray(2).equals(bytes.subarray(2))
                ) {
                    differing.push(`${group}/${file}`);
                }
            }
        }
        expect(frames).toBeGreaterThan(10000);
        expect(differing).toEqual([]);
    });

    it("leave every 435 sequence the same when nothing is renumbered, and move only its frames' groups when they are", () => {
        const differing: number[] = [];
        for (const [id, file] of store.groupFiles(2, 12)) {
            const sequence = decodeSequenceFile(id, file, '435');
            const same = encodeSequenceFile(
                rewriteSequenceFrames(sequence, group => group),
                'newer',
            );
            const moved = rewriteSequenceFrames(sequence, group => group + 7);
            const framesMoved = (sequence.frames ?? []).every(
                ({ frame }, i) => moved.frames![i].frame === frame + 7 * 65536 && moved.frames![i].length === sequence.frames![i].length,
            );
            if (!same.equals(encodeSequenceFile(sequence, 'newer')) || !framesMoved || moved.frameStep !== sequence.frameStep) {
                differing.push(id);
            }
        }
        expect(differing).toEqual([]);
    });
});
