import { Js5Store } from './js5';
import { decodeVarbitFile, decodeVarpFile, encodeVarbitFile, encodeVarpFile, rewriteVarbitVarp } from './var-codec';

describe('the varbit and varp codec', () => {
    const store = Js5Store.open('cache');

    it('encodes every 435 varbit and varp byte for byte', () => {
        const varbits = store.groupFiles(2, 14);
        const varps = store.groupFiles(2, 16);
        expect([varbits.size, varps.size]).toEqual([2866, 911]);
        expect([...varbits].filter(([id, file]) => !encodeVarbitFile(decodeVarbitFile(id, file)).equals(file))).toEqual([]);
        expect([...varps].filter(([id, file]) => !encodeVarpFile(decodeVarpFile(id, file)).equals(file))).toEqual([]);
    });

    it("renumbers a varbit's varp and nothing else", () => {
        const file = encodeVarbitFile({ gameId: 3000, varp: 900, lowBit: 4, highBit: 9 });
        expect(
            decodeVarbitFile(
                3000,
                rewriteVarbitVarp(file, 3000, varp => varp + 100),
            ),
        ).toEqual({ gameId: 3000, varp: 1000, lowBit: 4, highBit: 9 });
        expect(() => decodeVarbitFile(1, Buffer.from([2, 0]))).toThrow(/not one opcode 1/);
    });
});
