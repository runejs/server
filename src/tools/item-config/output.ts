import { createWriteStream, fstatSync } from 'fs';
import type { Writable } from 'stream';

/**
 * The server's logger writes straight to file descriptor 1, so anything that must stay machine-readable goes to
 * descriptor 3 when the caller opened one (`node cli.js 3>&1 1>&2`, as the npm scripts do) and to stdout otherwise.
 * The harness MCP server uses the same arrangement.
 */
export const OUTPUT_FD = 3;

export const outputStream = (): Writable => {
    try {
        fstatSync(OUTPUT_FD);
        return createWriteStream('', { fd: OUTPUT_FD });
    } catch {
        return process.stdout;
    }
};
