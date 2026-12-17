/*
 * A map square's l-file (archive 5, `l<x>_<y>`): the objects placed on it (docs/MODS.md#map-squares). Object ids rise in
 * smart-short deltas from -1; under each id its positions rise in smart-short deltas (stored plus one) from 0, a
 * position being level << 12 | x << 6 | y on the square, each followed by a byte, type << 2 | orientation. A zero
 * delta ends a list. A square's file is decrypted before it gets here: the cache stores the 435's under XTEA keys.
 */

export interface SquareLoc {
    objectId: number;
    /** On the square, 0 to 63. */
    x: number;
    y: number;
    level: number;
    type: number;
    orientation: number;
}

class Reader {
    private at = 0;
    public constructor(private readonly file: Buffer) {}
    public smart(): number {
        if (this.at >= this.file.length) {
            throw new Error(`an l-file ends inside its object list, at byte ${this.at}`);
        }
        return this.file[this.at] < 128 ? this.file[this.at++] : this.file.readUInt16BE((this.at += 2) - 2) - 32768;
    }
    public byte(): number {
        return this.file[this.at++];
    }
    public get position(): number {
        return this.at;
    }
}

export const decodeLocs = (file: Buffer): SquareLoc[] => {
    const reader = new Reader(file);
    const locs: SquareLoc[] = [];
    let objectId = -1;
    for (let idDelta = reader.smart(); idDelta !== 0; idDelta = reader.smart()) {
        objectId += idDelta;
        let position = 0;
        for (let positionDelta = reader.smart(); positionDelta !== 0; positionDelta = reader.smart()) {
            position += positionDelta - 1;
            const info = reader.byte();
            locs.push({
                objectId,
                x: (position >> 6) & 0x3f,
                y: position & 0x3f,
                level: (position >> 12) & 0x3,
                type: info >> 2,
                orientation: info & 0x3,
            });
        }
    }
    return locs;
};

const SMART_LIMIT = 32768;

export const encodeLocs = (locs: SquareLoc[]): Buffer => {
    const bytes: number[] = [];
    const smart = (value: number) => {
        if (value < 0 || value >= SMART_LIMIT) {
            throw new Error(`${value} does not fit an l-file's smart short`);
        }
        value < 128 ? bytes.push(value) : bytes.push(((value + SMART_LIMIT) >> 8) & 0xff, (value + SMART_LIMIT) & 0xff);
    };
    const position = (loc: SquareLoc) => (loc.level << 12) | (loc.x << 6) | loc.y;
    const byId = new Map<number, SquareLoc[]>();
    for (const loc of locs) {
        byId.set(loc.objectId, [...(byId.get(loc.objectId) ?? []), loc]);
    }
    let previousId = -1;
    for (const objectId of [...byId.keys()].sort((a, b) => a - b)) {
        smart(objectId - previousId);
        previousId = objectId;
        let previousPosition = 0;
        // Stable: two objects on one tile keep their order, as the source wrote them
        for (const loc of [...byId.get(objectId)!].sort((a, b) => position(a) - position(b))) {
            smart(position(loc) - previousPosition + 1);
            previousPosition = position(loc);
            bytes.push((loc.type << 2) | loc.orientation);
        }
        smart(0);
    }
    smart(0);
    return Buffer.from(bytes);
};

/** The l-file with its object ids renumbered by `map`; one it leaves alone comes out as it went in. */
export const rewriteLocObjects = (file: Buffer, map: (objectId: number) => number): Buffer => {
    const locs = decodeLocs(file);
    if (locs.every(loc => map(loc.objectId) === loc.objectId)) {
        return Buffer.from(file);
    }
    return encodeLocs(locs.map(loc => ({ ...loc, objectId: map(loc.objectId) })));
};
