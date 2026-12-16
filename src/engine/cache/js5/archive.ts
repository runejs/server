/**
 * A group of several files is stored as one payload: the files' contents chunk by chunk, then for every chunk and
 * file the 4-byte difference between the file's size in that chunk and the previous file's, then one byte giving
 * the number of chunks. File ids are not in the payload; the reference table lists them, in order.
 */

/**
 * Packs files as a single-chunk group payload, which is how every group in this revision is stored. A group of one
 * file is that file alone, with no size table: the client (CacheArchive) and the decoder below read it that way.
 */
export const encodeGroupFiles = (files: Buffer[]): Buffer => {
    if (files.length === 1) {
        return Buffer.from(files[0]);
    }
    const total = files.reduce((sum, file) => sum + file.length, 0);
    const out = Buffer.alloc(total + files.length * 4 + 1);
    let at = 0;
    for (const file of files) {
        file.copy(out, at);
        at += file.length;
    }
    let previous = 0;
    for (const file of files) {
        out.writeInt32BE(file.length - previous, at);
        previous = file.length;
        at += 4;
    }
    out.writeUInt8(1, at);
    return out;
};

/** Splits a group payload into its files, in the order the reference table lists them. */
export const decodeGroupFiles = (payload: Buffer, fileCount: number): Buffer[] => {
    if (fileCount === 1) {
        return [payload];
    }
    const chunks = payload.readUInt8(payload.length - 1);
    const tableStart = payload.length - 1 - chunks * fileCount * 4;
    const sizes: number[][] = [];
    let at = tableStart;
    for (let chunk = 0; chunk < chunks; chunk++) {
        sizes.push([]);
        let size = 0;
        for (let file = 0; file < fileCount; file++) {
            size += payload.readInt32BE(at);
            at += 4;
            sizes[chunk].push(size);
        }
    }
    const parts: Buffer[][] = Array.from({ length: fileCount }, () => []);
    let offset = 0;
    for (let chunk = 0; chunk < chunks; chunk++) {
        for (let file = 0; file < fileCount; file++) {
            parts[file].push(payload.subarray(offset, offset + sizes[chunk][file]));
            offset += sizes[chunk][file];
        }
    }
    return parts.map(chunksOfFile => Buffer.concat(chunksOfFile));
};
