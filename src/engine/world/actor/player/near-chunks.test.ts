import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import { Player } from '@engine/world/actor/player/player';
import { ChunkManager, SURROUNDING_CHUNK_RADIUS } from '@engine/world/map/chunk-manager';
import { Position } from '@engine/world/position';

const mockWorld: { chunkManager?: ChunkManager } = {};
jest.mock('@engine/world', () => ({
    // Asked for when it is used: the imports above come before it is there
    get activeWorld() {
        return mockWorld;
    },
}));
jest.mock('@server/game/game-server', () => ({ serverConfig: { encryptionEnabled: false }, filestore: {} }));
jest.mock('@engine/config/config-handler', () => ({ ...jest.requireActual('@engine/config/config-handler'), xteaRegions: {} }));

const [CLEARS_CHUNK, MAP, PIECES] = [64, 166, 1];
const CHUNK = 8;
/** How near the edge of its map, in tiles, a client's player comes before it is sent the next (walking-queue.ts). */
const MAP_EDGE = 16;
const MAP_SIZE = 104;
const ACROSS = 2 * SURROUNDING_CHUNK_RADIUS + 1;

/** A player who walks about, and which chunks their client is told of in each tick, by their south-west tiles. */
class Walker {
    private readonly player = Object.create(Player.prototype) as Player;
    private base = { x: 0, y: 0 };
    public maps = 0;
    /** The opcodes sent at each flush of the last tick, and those left for the next. */
    public flushes: number[][] = [];
    public leftOver: number[] = [];
    private flushed = 0;

    public constructor(private at: Position) {
        const fields = {
            _position: at,
            _lastMapRegionUpdatePosition: at,
            _nearbyChunks: [],
            instance: { map: null, getInstancedChunk: () => null },
            metadata: {},
            updateFlags: { mapRegionUpdateRequired: true, reset: () => this.setMapDue(false) },
            socket: { destroyed: true },
            camera: { flush: () => undefined },
            playerUpdateTask: { execute: async () => undefined },
            npcUpdateTask: { execute: async () => undefined },
            active: true,
        };
        for (const [name, value] of Object.entries(fields)) {
            Object.defineProperty(this.player, name, { value, writable: true, configurable: true });
        }
        Object.defineProperty(this.player, '_outgoingPackets', { value: new OutboundPacketHandler(this.player) });
        Object.assign(this.player.outgoingPackets, {
            socket: { destroyed: false, write: () => undefined },
            flushQueue: () => this.flush(),
        });
        this.player.refreshChunks();
    }

    private setMapDue(due: boolean): void {
        (this.player.updateFlags as { mapRegionUpdateRequired: boolean }).mapRegionUpdateRequired = due;
    }

    private get queued(): Buffer[] {
        return (this.player.outgoingPackets as unknown as { packetQueue: Buffer[] }).packetQueue;
    }

    private flush(): void {
        this.flushes.push(this.queued.slice(this.flushed).map(([opcode]) => opcode));
        this.flushed = this.queued.length;
    }

    public seesPieces(): void {
        Object.assign(this.player.outgoingPackets, { sendComposedMap: () => this.queued.push(Buffer.from([PIECES])) });
        Object.assign(this.player.instance, { cutOut: { pieceAt: () => ({}) } });
    }

    /** A tick in which they come to this tile; gives the chunks told of. */
    public async goes(x: number, y: number, withMap = false): Promise<string[]> {
        const chunkOf = (tile: Position) => mockWorld.chunkManager!.getChunkForWorldPosition(tile);
        const [from, to] = [this.at, new Position(x, y, 0)];
        const near = (at: number): boolean => at < MAP_EDGE || at >= MAP_SIZE - MAP_EDGE;
        this.at = to;
        Object.assign(this.player, { _position: to });
        if (!chunkOf(from).equals(chunkOf(to))) {
            this.player.metadata.updateChunk = { oldChunk: chunkOf(from), newChunk: chunkOf(to) };
            this.setMapDue(this.player.updateFlags.mapRegionUpdateRequired || near(x - this.base.x) || near(y - this.base.y));
        }
        this.setMapDue(this.player.updateFlags.mapRegionUpdateRequired || withMap);
        this.flushes = [];
        await this.player.update();
        await this.player.reset();
        this.leftOver = this.queued.slice(this.flushed).map(([opcode]) => opcode);
        this.flushed = 0;
        const told: string[] = [];
        for (const packet of this.queued.splice(0)) {
            if (packet[0] === MAP) {
                this.base = { x: (packet.readUInt16LE(5) - 6) * CHUNK, y: (packet.readUInt16LE(9) - 6) * CHUNK };
                this.maps++;
            } else if (packet[0] === CLEARS_CHUNK) {
                told.push(`${this.base.x + packet[2]},${this.base.y + packet[1]}`);
            }
        }
        return told;
    }

    public get holds(): number {
        return this.player.nearbyChunks.length;
    }
}

describe('the chunks a client is told of', () => {
    const START = new Position(3204, 3204, 0);

    beforeEach(() => {
        const manager = new ChunkManager();
        const known = new Map<string, ReturnType<ChunkManager['getChunk']>>();
        manager.getChunk = ({ x, y, level }) => {
            const key = `${x},${y},${level}`;
            const position = new Position(x, y, level);
            const equals = (other: { position: Position }): boolean => position.equals(other.position);
            known.set(key, known.get(key) ?? ({ position, equals, addPlayer: () => undefined, removePlayer: () => undefined } as never));
            return known.get(key)!;
        };
        mockWorld.chunkManager = manager;
    });

    it('are those three either way, all at first and then those that come near', async () => {
        const walker = new Walker(START);
        expect(new Set(await walker.goes(3204, 3204)).size).toBe(ACROSS * ACROSS);
        expect(await walker.goes(3207, 3204)).toEqual([]);
        const east = await walker.goes(3208, 3204);
        expect(east).toHaveLength(ACROSS);
        expect(new Set(east.map(told => told.split(',')[0]))).toEqual(new Set([`${3208 + SURROUNDING_CHUNK_RADIUS * CHUNK}`]));
    });

    it('are none past the edge of its map, and those once the map has moved, each told of once', async () => {
        const walker = new Walker(START);
        const told = await walker.goes(3204, 3204);
        // West to where the map is still the same: its edge lies two chunks off
        for (let x = 3199; x > 3204 - 6 * CHUNK + MAP_EDGE; x -= CHUNK) {
            told.push(...(await walker.goes(x, 3204)));
        }
        const atTheEdge = 3200 - 6 * CHUNK + MAP_EDGE;
        told.push(...(await walker.goes(atTheEdge, 3204)));
        expect(walker.maps).toBe(1);
        expect(walker.holds).toBe(ACROSS * (ACROSS - 1));
        const beyond = await walker.goes(atTheEdge - 1, 3204);
        expect(walker.maps).toBe(2);
        // The one that was past the edge, and the one that has come near
        expect(beyond).toHaveLength(2 * ACROSS);
        expect(walker.holds).toBe(ACROSS * ACROSS);
        const all = [...told, ...beyond];
        expect(new Set(all).size).toBe(all.length);
    });

    it('are those that a new map around the same chunk reaches', async () => {
        const walker = new Walker(START);
        await walker.goes(3204, 3204);
        for (let x = 3199; x >= 3200 - 6 * CHUNK + MAP_EDGE; x -= CHUNK) {
            await walker.goes(x, 3204);
        }
        const at = 3200 - 6 * CHUNK + MAP_EDGE;
        await walker.goes(at, 3204);
        expect(await walker.goes(at + 1, 3204, true)).toHaveLength(ACROSS);
        expect(walker.holds).toBe(ACROSS * ACROSS);
    });

    it('come again when one walks back to them, for they may have changed meanwhile', async () => {
        const walker = new Walker(START);
        await walker.goes(3204, 3204);
        const east = await walker.goes(3208, 3204);
        expect(east).toHaveLength(ACROSS);
        await walker.goes(3207, 3204);
        expect(await walker.goes(3208, 3204)).toEqual(east);
    });

    it('are told of in the tick of the map or the step, once the sync has gone', async () => {
        const walker = new Walker(START);
        for (const [x, chunks] of [
            [3204, ACROSS * ACROSS],
            [3208, ACROSS],
        ]) {
            await walker.goes(x, 3204);
            const [withSync, after] = walker.flushes;
            expect(withSync).not.toContain(CLEARS_CHUNK);
            expect(after.filter(opcode => opcode === CLEARS_CHUNK)).toHaveLength(chunks);
            expect(walker.leftOver).toEqual([]);
        }
    });

    it('are told of a tick after a map of pieces', async () => {
        const walker = new Walker(START);
        walker.seesPieces();
        await walker.goes(3204, 3204);
        expect(walker.flushes).toHaveLength(1);
        expect(walker.flushes[0]).toEqual([PIECES]);
        expect(walker.leftOver).toHaveLength(ACROSS * ACROSS);
    });
});
