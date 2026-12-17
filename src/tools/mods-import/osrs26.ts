import { type SpotAnimDefinition, encodeSpotAnimFile } from '@engine/cache/spotanim-codec';

/*
 * OSRS build 26's NPC, object and item definitions, translated into the 435's layout so that our own codecs decode
 * them (docs/MODS.md#the-importer). Each opcode is read with its payload's length, as the probe's walkers do: one the
 * 435 shares is copied as it is, the two transforms with a default child become the 435's without it, and one the 435
 * lacks is dropped and reported. An opcode neither knows refuses the import.
 */

export type DefinitionKind = 'npc' | 'object' | 'item';

/** What the 435 cannot hold, by opcode, said in words for the import's report. */
export const DROPPED_MEANING: Record<DefinitionKind, Record<number, string>> = {
    npc: {
        41: 'retextures',
        109: 'no smooth walk (a flag)',
        111: 'a render flag',
        118: "a transform's default NPC (the transform itself is kept)",
        249: 'params',
    },
    object: {
        27: 'clip type 1 (a flag the server may want for pathing)',
        41: 'retextures',
        81: 'contoured ground',
        82: 'a map function',
        92: "a transform's default object (the transform itself is kept)",
        249: 'params',
    },
    item: {
        41: 'retextures',
        42: 'a shift-click drop index',
        139: 'a bought item',
        140: 'a bought template',
        148: 'a placeholder item',
        149: 'a placeholder template',
        249: 'params',
    },
};

class Reader {
    public at = 0;
    public constructor(public readonly data: Buffer) {}
    public skip(bytes: number): void {
        this.at += bytes;
    }
    public u8(): number {
        return this.data[this.at++];
    }
    public u16(): number {
        this.at += 2;
        return this.data.readUInt16BE(this.at - 2);
    }
    public string(): void {
        while (this.data[this.at++] !== 0) {
            if (this.at > this.data.length) {
                throw new Error('a string runs past the end');
            }
        }
    }
    public params(): void {
        const count = this.u8();
        for (let i = 0; i < count; i++) {
            const isString = this.u8();
            this.skip(3);
            isString ? this.string() : this.skip(4);
        }
    }
    public pairs(): void {
        this.skip(this.u8() * 4);
    }
}

/** Skips an opcode's payload; false for an opcode the kind does not have in OSRS 26. */
const skipPayload = (kind: DefinitionKind, opcode: number, r: Reader): boolean => {
    if (kind === 'npc') {
        if (opcode === 1 || opcode === 60) r.skip(r.u8() * 2);
        else if (opcode === 2 || (opcode >= 30 && opcode < 35)) r.string();
        else if (opcode === 12) r.skip(1);
        else if ([13, 14, 15, 16, 95, 97, 98, 102, 103].includes(opcode)) r.skip(2);
        else if (opcode === 17) r.skip(8);
        else if (opcode === 40 || opcode === 41) r.pairs();
        else if ([93, 99, 107, 109, 111].includes(opcode)) {
            // no payload
        } else if (opcode === 100 || opcode === 101) r.skip(1);
        else if (opcode === 106 || opcode === 118) {
            r.skip(opcode === 118 ? 6 : 4);
            r.skip((r.u8() + 1) * 2);
        } else if (opcode === 249) r.params();
        else return false;
        return true;
    }
    if (kind === 'object') {
        if (opcode === 1) r.skip(r.u8() * 3);
        else if (opcode === 5) r.skip(r.u8() * 2);
        else if (opcode === 2 || (opcode >= 30 && opcode < 35)) r.string();
        else if ([14, 15, 19, 28, 29, 39, 69, 75, 81].includes(opcode)) r.skip(1);
        else if ([17, 18, 21, 22, 23, 27, 62, 64, 73, 74].includes(opcode)) {
            // no payload
        } else if ([24, 60, 65, 66, 67, 68, 70, 71, 72, 82].includes(opcode)) r.skip(2);
        else if (opcode === 40 || opcode === 41) r.pairs();
        else if (opcode === 77 || opcode === 92) {
            r.skip(opcode === 92 ? 6 : 4);
            r.skip((r.u8() + 1) * 2);
        } else if (opcode === 78) r.skip(3);
        else if (opcode === 79) {
            r.skip(5);
            r.skip(r.u8() * 2);
        } else if (opcode === 249) r.params();
        else return false;
        return true;
    }
    if (opcode === 2 || (opcode >= 30 && opcode < 40)) r.string();
    else if ([1, 4, 5, 6, 7, 8, 10, 24, 26, 78, 79, 90, 91, 92, 93, 95, 97, 98, 110, 111, 112, 139, 140, 148, 149].includes(opcode))
        r.skip(2);
    else if ([11, 16, 65].includes(opcode)) {
        // no payload
    } else if (opcode === 12) r.skip(4);
    else if (opcode === 23 || opcode === 25) r.skip(3);
    else if (opcode === 40 || opcode === 41) r.pairs();
    else if ([42, 113, 114, 115].includes(opcode)) r.skip(1);
    else if (opcode >= 100 && opcode < 110) r.skip(4);
    else if (opcode === 249) r.params();
    else return false;
    return true;
};

export interface Translated {
    /** The definition in the 435's layout. */
    file: Buffer;
    /** The opcodes the 435 lacks, dropped (or, for the two transforms, cut down), in the order met. */
    dropped: number[];
}

/** One OSRS 26 definition in the 435's layout, or an error naming the definition and the opcode. */
export const translateDefinition = (kind: DefinitionKind, id: number, data: Buffer): Translated => {
    const r = new Reader(data);
    const out: Buffer[] = [];
    const dropped: number[] = [];
    for (;;) {
        if (r.at >= data.length) {
            throw new Error(`OSRS 26 ${kind} ${id} ends without its closing opcode`);
        }
        const start = r.at;
        const opcode = r.u8();
        if (opcode === 0) {
            break;
        }
        if (!skipPayload(kind, opcode, r)) {
            throw new Error(`OSRS 26 ${kind} ${id} has opcode ${opcode}, which neither the 435 nor the importer knows`);
        }
        if (r.at > data.length) {
            throw new Error(`OSRS 26 ${kind} ${id}'s opcode ${opcode} runs past its end`);
        }
        const meaning = DROPPED_MEANING[kind][opcode];
        if ((kind === 'npc' && opcode === 118) || (kind === 'object' && opcode === 92)) {
            // varbit, varp, default child, count, children: the 435's 106 / 77 is the same without the default
            const body = data.subarray(start + 1, r.at);
            out.push(Buffer.from([kind === 'npc' ? 106 : 77]), body.subarray(0, 4), body.subarray(6));
            dropped.push(opcode);
        } else if (meaning) {
            dropped.push(opcode);
        } else {
            out.push(data.subarray(start, r.at));
        }
    }
    if (r.at !== data.length) {
        throw new Error(`OSRS 26 ${kind} ${id} has ${data.length - r.at} bytes after its closing opcode`);
    }
    out.push(Buffer.from([0]));
    return { file: Buffer.concat(out), dropped };
};

/**
 * An OSRS 26 spot anim in the 435's layout: the same opcodes, except that OSRS writes its recolours as opcode 40 with
 * a count and pairs, where the 435 writes each pair as opcodes 40 + i and 50 + i.
 */
export const translateSpotAnim = (id: number, data: Buffer): Buffer => {
    const spot: SpotAnimDefinition = { gameId: id };
    let at = 0;
    const short = () => {
        at += 2;
        return data.readUInt16BE(at - 2);
    };
    for (;;) {
        if (at >= data.length) {
            throw new Error(`OSRS 26 spot anim ${id} ends without its closing opcode`);
        }
        const opcode = data[at++];
        if (opcode === 0) break;
        if (opcode === 1) spot.model = short();
        else if (opcode === 2) spot.sequence = short();
        else if (opcode === 4) spot.resizeX = short();
        else if (opcode === 5) spot.resizeY = short();
        else if (opcode === 6) spot.rotation = short();
        else if (opcode === 7) spot.ambient = data[at++];
        else if (opcode === 8) spot.contrast = data[at++];
        else if (opcode === 40) spot.recolours = Array.from({ length: data[at++] }, () => [short(), short()] as [number, number]);
        else throw new Error(`OSRS 26 spot anim ${id} has opcode ${opcode}, which neither the 435 nor the importer knows`);
    }
    return encodeSpotAnimFile(spot);
};
