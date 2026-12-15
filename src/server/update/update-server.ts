import { existsSync } from 'fs';
import type { Server, Socket } from 'net';
import { join } from 'path';
import { Js5Store, containerCrc } from '@engine/cache/js5';
import { ByteBuffer, logger } from '@runejs/common';
import { SocketServer, parseServerConfig } from '@runejs/common/net';

/**
 * The JS5 update server the client downloads the cache from. It serves the built cache (the source cache with the
 * groups the server builds from config, see `@engine/cache/build-cache`), never the source cache itself. It was the
 * npm package @runejs/update-server 1.4.0; it lives here so it reads the built cache with the server's own store and
 * can reload it.
 */

interface UpdateServerConfig {
    updateServerHost: string;
    updateServerPort: number;
    /** The cache the server builds; what clients are given. */
    builtCacheDir?: string;
}

export const DEFAULT_BUILT_CACHE_DIR = '.cache/build';
const CLIENT_REVISION = 435;
/** The client's response block size: every 512 bytes of a response after the header, a 255 marker byte. */
const BLOCK = 512;

export class UpdateServer {
    private store: Js5Store;
    private crcTable: Buffer;

    public constructor(public readonly builtCacheDir: string) {
        if (!existsSync(join(builtCacheDir, 'main_file_cache.dat2'))) {
            throw new Error(`No built cache at ${builtCacheDir}. Run 'npm run cache:build' in the server first.`);
        }
        this.store = Js5Store.open(builtCacheDir);
        this.crcTable = this.buildCrcTable();
    }

    /** Reads the built cache again, after a rebuild, without dropping connections. */
    public reload(): void {
        this.store = Js5Store.open(this.builtCacheDir);
        this.crcTable = this.buildCrcTable();
        logger.info(`Update server reloaded the built cache from ${this.builtCacheDir}.`);
    }

    /** The bytes a request for one file is answered with, or null when the cache has no such file. */
    public response(index: number, file: number): Buffer | null {
        const stored = index === 255 && file === 255 ? this.crcTable : this.store.read(index, file);
        if (!stored || stored.length === 0) {
            return null;
        }
        // The container without its version trailer: compression byte, length, (uncompressed length,) payload.
        const length = stored.readInt32BE(1) + (stored[0] === 0 ? 5 : 9);
        const out: number[] = [index, file >> 8, file & 0xff];
        let column = 3;
        for (let i = 0; i < length; i++) {
            if (column === BLOCK) {
                out.push(255);
                column = 1;
            }
            out.push(stored[i]);
            column++;
        }
        return Buffer.from(out);
    }

    /** File 255 of index 255: the CRC of every reference table, which the client compares with its own. */
    private buildCrcTable(): Buffer {
        const tables: number[] = [];
        for (let index = 0; index < 255; index++) {
            const stored = this.store.read(255, index);
            if (!stored) {
                break;
            }
            tables.push(containerCrc(stored, false));
        }
        // As @runejs/update-server wrote it, which the client has always accepted: the length field is six bytes
        // per table (the size of their idx255 entries), the CRCs four each, the rest zeros.
        const table = Buffer.alloc(5 + tables.length * 6);
        table.writeUInt8(0, 0);
        table.writeInt32BE(tables.length * 6, 1);
        tables.forEach((crc, i) => table.writeInt32BE(crc | 0, 5 + i * 4));
        return table;
    }
}

class UpdateServerConnection extends SocketServer {
    private queue: { index: number; file: number }[] = [];

    public constructor(
        private readonly server: UpdateServer,
        socket: Socket,
    ) {
        super(socket);
    }

    public initialHandshake(buffer: ByteBuffer): boolean {
        const ok = buffer.get('INT') === CLIENT_REVISION;
        this.socket.write(Buffer.from([ok ? 0 : 6])); // 6: out of date
        return ok;
    }

    public decodeMessage(buffer: ByteBuffer): void {
        while (buffer.readable >= 4) {
            const type = buffer.get('byte', 'u');
            const index = buffer.get('byte', 'u');
            const file = buffer.get('short', 'u');
            if (type === 0 || type === 1) {
                // queued and urgent requests are both answered in order
                this.queue.push({ index, file });
            } else if (type === 2 || type === 3) {
                // logged in / logged out: the client drops what it had asked for
                this.queue = [];
            }
            while (this.queue.length > 0) {
                const request = this.queue.shift()!;
                const response = this.server.response(request.index, request.file);
                if (!response) {
                    logger.warn(`Update server: the client asked for ${request.index}/${request.file}, which the cache does not hold.`);
                    continue;
                }
                this.socket.write(response);
            }
        }
    }

    public connectionDestroyed(): void {}
}

/**
 * Starts the update server from the server config.
 * @param configDir The config directory, `config` by default.
 */
export const launchUpdateServer = (configDir?: string): { server: Server; updateServer: UpdateServer } => {
    const config = parseServerConfig<UpdateServerConfig>({ configDir });
    const updateServer = new UpdateServer(config.builtCacheDir || DEFAULT_BUILT_CACHE_DIR);
    logger.info(`Serving the built cache from ${updateServer.builtCacheDir}.`);
    const server = SocketServer.launch<UpdateServerConnection>(
        'Update Server',
        config.updateServerHost,
        config.updateServerPort,
        socket => new UpdateServerConnection(updateServer, socket),
    );
    return { server, updateServer };
};
