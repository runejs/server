import { encryptedEnd, isZeroKey, xteaDecrypt } from './xtea';
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { encodeGroupFiles, decodeGroupFiles } from './archive';
import { type Compression, containerCrc, decodeContainer, encodeContainer } from './container';
import { type ReferenceTable, decodeReferenceTable, encodeReferenceTable } from './reference-table';
import { appendSectors, readIndexEntry, readSectors, writeIndexEntry } from './sectors';

const META_INDEX = 255;
const CACHE_FILE = /^main_file_cache\.(dat2|idx(\d+))$/;

/**
 * A JS5 cache held in memory as its raw files, which can read any stored file, replace one group, and be written
 * out again. Everything it does not replace stays byte for byte what was read.
 */
/** One group for {@link Js5Store.replaceGroups} to write. */
export interface GroupWrite {
    groupId: number;
    files: Buffer[] | Map<number, Buffer>;
    version: number;
    compression: Compression;
    nameHash?: number;
}

export class Js5Store {
    private constructor(
        private data: Buffer,
        private readonly indexes: Map<number, Buffer>,
    ) {}

    public static open(dir: string): Js5Store {
        const indexes = new Map<number, Buffer>();
        let data: Buffer | null = null;
        for (const name of readdirSync(dir)) {
            const match = CACHE_FILE.exec(name);
            if (!match) {
                continue;
            }
            const contents = readFileSync(join(dir, name));
            if (match[1] === 'dat2') {
                data = contents;
            } else {
                indexes.set(Number(match[2]), contents);
            }
        }
        if (!data || !indexes.has(META_INDEX)) {
            throw new Error(`${dir} holds no JS5 cache (main_file_cache.dat2 and .idx255).`);
        }
        return new Js5Store(data, indexes);
    }

    /** The stored bytes of a file: a container, with its version trailer when it has one. */
    public read(indexId: number, fileId: number): Buffer | null {
        const index = this.indexes.get(indexId);
        const entry = index ? readIndexEntry(index, fileId) : null;
        return entry ? readSectors(this.data, indexId, fileId, entry) : null;
    }

    /** An index's reference table, decoded once until the table is written again. Read it; do not change it. */
    public referenceTable(indexId: number): ReferenceTable {
        let table = this.tables.get(indexId);
        if (!table) {
            const stored = this.read(META_INDEX, indexId);
            if (!stored) {
                throw new Error(`Index ${indexId} has no reference table.`);
            }
            table = decodeReferenceTable(decodeContainer(stored).data);
            this.tables.set(indexId, table);
        }
        return table;
    }

    private readonly tables = new Map<number, ReferenceTable>();

    /** Whether the cache has an index `indexId`: a reference table for it in index 255. */
    public hasIndex(indexId: number): boolean {
        return this.read(META_INDEX, indexId) !== null;
    }

    /**
     * Adds an index the cache does not have yet: an empty reference table under its id in index 255 (format 5, no
     * names, as every 435 table), which `replaceGroup` then fills. Its idx file is written with its first group.
     */
    public createIndex(indexId: number, compression: Compression): void {
        if (this.hasIndex(indexId)) {
            throw new Error(`Index ${indexId} already exists.`);
        }
        const table: ReferenceTable = { format: 5, settings: 0, groups: new Map() };
        this.writeFile(META_INDEX, indexId, encodeContainer(encodeReferenceTable(table), compression));
    }

    /** The size the data file (main_file_cache.dat2) has now. */
    public get dataSize(): number {
        return this.data.length;
    }

    /** A group's files by id, from the reference table's child list; `key` decrypts a map square's l-file. */
    public groupFiles(indexId: number, groupId: number, key?: readonly number[]): Map<number, Buffer> {
        const entry = this.referenceTable(indexId).groups.get(groupId);
        const stored = this.read(indexId, groupId);
        if (!entry || !stored) {
            throw new Error(`Index ${indexId} has no group ${groupId}.`);
        }
        const container = isZeroKey(key) ? stored : xteaDecrypt(stored, key!, 5, encryptedEnd(stored));
        const files = decodeGroupFiles(decodeContainer(container).data, entry.children.length);
        return new Map(entry.children.map((child, i) => [child.id, files[i]]));
    }

    /**
     * Replaces (or adds) a group with files 0 to n-1 (or a map's, at their own ids), wrapped and compressed as given, and
     * rewrites the index's reference table (same compression as before) with the group's new CRC, version and children.
     * @returns The CRC the reference table now holds for the group.
     */
    public replaceGroup(
        indexId: number,
        groupId: number,
        files: Buffer[] | Map<number, Buffer>,
        version: number,
        compression: Compression,
        options: { nameHash?: number } = {},
    ): number {
        return this.replaceGroups(indexId, [{ groupId, files, version, compression, nameHash: options.nameHash }])[0];
    }

    /**
     * Replaces (or adds) several groups of one index, rewriting its reference table once: a mod's many models would
     * otherwise each re-encode the model index's whole table.
     * @returns The CRC the reference table now holds for each group, in order.
     */
    public replaceGroups(indexId: number, groups: GroupWrite[]): number[] {
        const tableStored = this.read(META_INDEX, indexId)!;
        const { compression: tableCompression, data: tableData } = decodeContainer(tableStored);
        const table = decodeReferenceTable(tableData);
        const crcs = groups.map(({ groupId, files, version, compression, nameHash }) => {
            // A list is files 0 to n-1; a map keeps each file's own id (a frame group's frames), in id order.
            const ids = Array.isArray(files) ? files.map((_, id) => id) : [...files.keys()].sort((a, b) => a - b);
            const contents = Array.isArray(files) ? files : ids.map(id => (files as Map<number, Buffer>).get(id)!);
            const container = encodeContainer(encodeGroupFiles(contents), compression, version);
            const crc = containerCrc(container, true);
            this.writeFile(indexId, groupId, container);
            const old = table.groups.get(groupId);
            const oldNames = new Map(old?.children.map(child => [child.id, child.nameHash]));
            table.groups.set(groupId, {
                ...old,
                // A group added to a named index needs a name of its own; a replaced one keeps its old name otherwise
                nameHash: nameHash ?? old?.nameHash,
                crc,
                version,
                children: ids.map(id => ({ id, nameHash: oldNames.get(id) })),
            });
            return crc;
        });
        this.writeFile(META_INDEX, indexId, encodeContainer(encodeReferenceTable(table), tableCompression));
        return crcs;
    }

    /** Writes the cache files to `dir`; other files there are left alone. */
    public write(dir: string): void {
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'main_file_cache.dat2'), this.data);
        for (const [id, index] of this.indexes) {
            writeFileSync(join(dir, `main_file_cache.idx${id}`), index);
        }
    }

    private writeFile(indexId: number, fileId: number, stored: Buffer): void {
        if (indexId === META_INDEX) {
            this.tables.delete(fileId);
        }
        const { data, entry } = appendSectors(this.data, indexId, fileId, stored);
        this.data = data;
        this.indexes.set(indexId, writeIndexEntry(this.indexes.get(indexId) ?? Buffer.alloc(0), fileId, entry));
    }
}
