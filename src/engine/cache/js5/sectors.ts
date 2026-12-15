/**
 * The on-disk JS5 layout: `main_file_cache.dat2` is a chain of 520-byte sectors, and `main_file_cache.idx<n>` holds
 * a 6-byte entry (24-bit size, 24-bit first sector) per file of index `n`; `idx255` indexes the reference tables.
 */

export const SECTOR_LENGTH = 520;
const INDEX_ENTRY_LENGTH = 6;

/** A sector's header grows from 8 to 10 bytes for file ids above 0xffff, leaving 510 bytes of data. */
const header = (fileId: number) => (fileId > 0xffff ? { length: 10, data: 510 } : { length: 8, data: 512 });

export interface IndexEntry {
    size: number;
    sector: number;
}

export const readIndexEntry = (indexFile: Buffer, fileId: number): IndexEntry | null => {
    const at = fileId * INDEX_ENTRY_LENGTH;
    if (at < 0 || at + INDEX_ENTRY_LENGTH > indexFile.length) {
        return null;
    }
    const size = indexFile.readUIntBE(at, 3);
    const sector = indexFile.readUIntBE(at + 3, 3);
    return size === 0 && sector === 0 ? null : { size, sector };
};

/** Writes a file's entry; returns the index file, a larger copy when the id lies beyond its end. */
export const writeIndexEntry = (indexFile: Buffer, fileId: number, entry: IndexEntry): Buffer => {
    const at = fileId * INDEX_ENTRY_LENGTH;
    let out = indexFile;
    if (at + INDEX_ENTRY_LENGTH > out.length) {
        out = Buffer.alloc(at + INDEX_ENTRY_LENGTH);
        indexFile.copy(out);
    }
    out.writeUIntBE(entry.size, at, 3);
    out.writeUIntBE(entry.sector, at + 3, 3);
    return out;
};

/** Follows a file's sector chain, checking every header against the file it should belong to. */
export const readSectors = (data: Buffer, indexId: number, fileId: number, entry: IndexEntry): Buffer => {
    const { length: headerLength, data: chunkLength } = header(fileId);
    const out = Buffer.alloc(entry.size);
    let written = 0;
    let sector = entry.sector;
    for (let chunk = 0; written < entry.size; chunk++) {
        const at = sector * SECTOR_LENGTH;
        if (sector <= 0 || at + headerLength > data.length) {
            throw new Error(`File ${indexId}/${fileId}: sector ${sector} lies outside the data file.`);
        }
        const id = fileId > 0xffff ? data.readInt32BE(at) : data.readUInt16BE(at);
        const idLength = fileId > 0xffff ? 4 : 2;
        const sectorChunk = data.readUInt16BE(at + idLength);
        const next = data.readUIntBE(at + idLength + 2, 3);
        const sectorIndex = data.readUInt8(at + idLength + 5);
        if (id !== fileId || sectorChunk !== chunk || sectorIndex !== indexId) {
            throw new Error(`File ${indexId}/${fileId}: sector ${sector} belongs to ${sectorIndex}/${id} chunk ${sectorChunk}.`);
        }
        const take = Math.min(chunkLength, entry.size - written);
        data.copy(out, written, at + headerLength, at + headerLength + take);
        written += take;
        sector = next;
    }
    return out;
};

/**
 * Appends a file to the end of the data file as a chain of whole sectors (the last zero padded: readers copy whole
 * sectors) and returns the grown data file with the entry that finds the file. Sectors the file occupied before are
 * left in place, unreferenced.
 */
export const appendSectors = (data: Buffer, indexId: number, fileId: number, file: Buffer): { data: Buffer; entry: IndexEntry } => {
    const { length: headerLength, data: chunkLength } = header(fileId);
    const chunks = Math.max(1, Math.ceil(file.length / chunkLength));
    const first = Math.max(1, Math.ceil(data.length / SECTOR_LENGTH));
    const out = Buffer.alloc((first + chunks) * SECTOR_LENGTH);
    data.copy(out);
    for (let chunk = 0; chunk < chunks; chunk++) {
        const sector = first + chunk;
        let at = sector * SECTOR_LENGTH;
        if (fileId > 0xffff) {
            out.writeInt32BE(fileId, at);
            at += 4;
        } else {
            out.writeUInt16BE(fileId, at);
            at += 2;
        }
        out.writeUInt16BE(chunk, at);
        out.writeUIntBE(chunk === chunks - 1 ? 0 : sector + 1, at + 2, 3);
        out.writeUInt8(indexId, at + 5);
        const start = chunk * chunkLength;
        file.copy(out, sector * SECTOR_LENGTH + headerLength, start, Math.min(file.length, start + chunkLength));
    }
    return { data: out, entry: { size: file.length, sector: first } };
};
