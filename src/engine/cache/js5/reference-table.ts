/**
 * An index's reference table: the file stored under the index's id in index 255. It lists every group's id, CRC,
 * version and child file ids, and optionally name hashes and whirlpool digests. Formats 5 and 6 (6 adds the
 * table's own version after the format byte); every index in revision 435 is format 5 without names or digests.
 */

const NAME_FLAG = 0x1;
const WHIRLPOOL_FLAG = 0x2;

export interface GroupEntry {
    crc: number;
    version: number;
    nameHash?: number;
    whirlpool?: Buffer;
    children: { id: number; nameHash?: number }[];
}

export interface ReferenceTable {
    format: number;
    version?: number;
    settings: number;
    groups: Map<number, GroupEntry>;
}

class Reader {
    public at = 0;
    public constructor(private readonly buffer: Buffer) {}
    public u8 = () => this.buffer.readUInt8(this.at++);
    public u16 = () => {
        const value = this.buffer.readUInt16BE(this.at);
        this.at += 2;
        return value;
    };
    public i32 = () => {
        const value = this.buffer.readInt32BE(this.at);
        this.at += 4;
        return value;
    };
    public bytes = (length: number) => {
        const value = Buffer.from(this.buffer.subarray(this.at, this.at + length));
        this.at += length;
        return value;
    };
}

export const decodeReferenceTable = (data: Buffer): ReferenceTable => {
    const r = new Reader(data);
    const format = r.u8();
    if (format < 5 || format > 6) {
        throw new Error(`Reference table format ${format} is not supported.`);
    }
    const version = format >= 6 ? r.i32() : undefined;
    const settings = r.u8();
    const ids: number[] = [];
    let id = 0;
    const count = r.u16();
    for (let i = 0; i < count; i++) {
        id += r.u16();
        ids.push(id);
    }
    const groups = new Map<number, GroupEntry>();
    for (const groupId of ids) {
        groups.set(groupId, { crc: 0, version: 0, children: [] });
    }
    if (settings & NAME_FLAG) {
        for (const groupId of ids) {
            groups.get(groupId)!.nameHash = r.i32();
        }
    }
    for (const groupId of ids) {
        groups.get(groupId)!.crc = r.i32();
    }
    if (settings & WHIRLPOOL_FLAG) {
        for (const groupId of ids) {
            groups.get(groupId)!.whirlpool = r.bytes(64);
        }
    }
    for (const groupId of ids) {
        groups.get(groupId)!.version = r.i32();
    }
    const childCounts = ids.map(() => r.u16());
    ids.forEach((groupId, index) => {
        let child = 0;
        for (let i = 0; i < childCounts[index]; i++) {
            child += r.u16();
            groups.get(groupId)!.children.push({ id: child });
        }
    });
    if (settings & NAME_FLAG) {
        for (const groupId of ids) {
            for (const child of groups.get(groupId)!.children) {
                child.nameHash = r.i32();
            }
        }
    }
    return { format, version, settings, groups };
};

export const encodeReferenceTable = (table: ReferenceTable): Buffer => {
    const ids = [...table.groups.keys()].sort((a, b) => a - b);
    const out: number[] = [];
    const u8 = (value: number) => out.push(value & 0xff);
    const u16 = (value: number) => out.push((value >> 8) & 0xff, value & 0xff);
    const i32 = (value: number) => out.push((value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff);

    u8(table.format);
    if (table.format >= 6) {
        i32(table.version ?? 0);
    }
    u8(table.settings);
    u16(ids.length);
    let previous = 0;
    for (const id of ids) {
        u16(id - previous);
        previous = id;
    }
    const group = (id: number) => table.groups.get(id)!;
    if (table.settings & NAME_FLAG) {
        ids.forEach(id => i32(group(id).nameHash ?? 0));
    }
    ids.forEach(id => i32(group(id).crc));
    if (table.settings & WHIRLPOOL_FLAG) {
        ids.forEach(id => out.push(...(group(id).whirlpool ?? Buffer.alloc(64))));
    }
    ids.forEach(id => i32(group(id).version));
    ids.forEach(id => u16(group(id).children.length));
    for (const id of ids) {
        let previousChild = 0;
        for (const child of group(id).children) {
            u16(child.id - previousChild);
            previousChild = child.id;
        }
    }
    if (table.settings & NAME_FLAG) {
        ids.forEach(id => group(id).children.forEach(child => i32(child.nameHash ?? 0)));
    }
    return Buffer.from(out);
};
