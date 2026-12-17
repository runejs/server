import { isDeepStrictEqual } from 'util';
import { Js5Store } from './js5';
import { decodeSpotAnimFile, encodeSpotAnimFile, rewriteSpotAnim } from './spotanim-codec';

describe('the spot anim codec', () => {
    it("round-trips every one of the 435's spot anims: every field the same, never longer", () => {
        const files = Js5Store.open('cache').groupFiles(2, 13);
        expect(files.size).toBe(877);
        const differing = [...files].filter(([id, file]) => {
            const spot = decodeSpotAnimFile(id, file);
            const encoded = encodeSpotAnimFile(spot);
            return !isDeepStrictEqual(decodeSpotAnimFile(id, encoded), spot) || encoded.length > file.length;
        });
        expect(differing.map(([id]) => id)).toEqual([]);
        // 858 come out byte for byte; 19 write their opcodes in another order (8 before 7, sizes before the sequence)
        const reordered = [...files].filter(([id, file]) => !encodeSpotAnimFile(decodeSpotAnimFile(id, file)).equals(file));
        expect(reordered.length).toBe(19);
    });

    it('renumbers its model and sequence and nothing else', () => {
        const file = encodeSpotAnimFile({ gameId: 1, model: 28083, sequence: 7022, ambient: 30, recolours: [[1, 2]] });
        expect(
            decodeSpotAnimFile(
                1,
                rewriteSpotAnim(
                    file,
                    1,
                    () => 30000,
                    () => 7100,
                ),
            ),
        ).toEqual({
            gameId: 1,
            model: 30000,
            sequence: 7100,
            ambient: 30,
            recolours: [[1, 2]],
        });
    });
});
