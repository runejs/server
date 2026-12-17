/*
 * Varbits (config group 14) and varps (group 16), the same in the 435 and OSRS 26 (docs/MODS.md#cache). A varbit is a
 * run of bits in a varp: opcode 1, the varp (u16) and its lowest and highest bit (u8 each). A varp is a player
 * variable, its only field the type (opcode 5, u16) that makes the client act on some of them (its settings); a
 * plain one has none.
 */

export interface VarbitDefinition {
    gameId: number;
    varp: number;
    lowBit: number;
    highBit: number;
}

export interface VarpDefinition {
    gameId: number;
    /** Set only when the file carries opcode 5. */
    type?: number;
}

export const encodeVarbitFile = ({ varp, lowBit, highBit }: VarbitDefinition): Buffer =>
    Buffer.from([1, varp >> 8, varp & 0xff, lowBit, highBit, 0]);

export const decodeVarbitFile = (gameId: number, file: Buffer): VarbitDefinition => {
    if (file.length !== 6 || file[0] !== 1 || file[5] !== 0) {
        throw new Error(`Varbit ${gameId} is not one opcode 1 and its end (${file.toString('hex')}).`);
    }
    return { gameId, varp: file.readUInt16BE(1), lowBit: file[3], highBit: file[4] };
};

export const encodeVarpFile = ({ type }: VarpDefinition): Buffer =>
    type === undefined ? Buffer.from([0]) : Buffer.from([5, type >> 8, type & 0xff, 0]);

export const decodeVarpFile = (gameId: number, file: Buffer): VarpDefinition => {
    if (file.length === 1 && file[0] === 0) {
        return { gameId };
    }
    if (file.length !== 4 || file[0] !== 5 || file[3] !== 0) {
        throw new Error(`Varp ${gameId} is not an empty definition or opcode 5 and its end (${file.toString('hex')}).`);
    }
    return { gameId, type: file.readUInt16BE(1) };
};

/** The varbit file with its varp renumbered by `map`. */
export const rewriteVarbitVarp = (file: Buffer, gameId: number, map: (varp: number) => number): Buffer => {
    const varbit = decodeVarbitFile(gameId, file);
    return encodeVarbitFile({ ...varbit, varp: map(varbit.varp) });
};
