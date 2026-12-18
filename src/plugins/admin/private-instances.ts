import type { Player } from '@engine/world/actor/player/player';
import { type Arena, openArena } from '@engine/world/arena';
import type { Area } from '@engine/world/map/area';
import type { Position } from '@engine/world/position';

/**
 * Private copies of a place for live tests, made through the admin channel: each a templated copy of the map around
 * a tile (the same tiles, objects and collision), owned by one player, so what a test spawns there never leaks into
 * the shared world. They are arenas (`openArena`): the owner is put in the copy as it opens, and it closes, putting
 * them back in the shared world, when they walk out of it, teleport out, die or log out, or on `close`.
 */

const CHUNK = 8;

export interface PrivateInstanceSize {
    /** How many chunks (8 tiles) the copy reaches past the middle one, each way: 1 makes a 24-tile square. */
    chunks?: number;
    /** Or the tiles it must at least cover, centred on `around`: rounded up to whole chunks. */
    width?: number;
    height?: number;
}

/** The chunks a copy reaches past its middle one, each way, to cover the size asked for. One by default. */
export const radiusChunksFor = (size: PrivateInstanceSize = {}): number => {
    if (size.chunks !== undefined) {
        if (!Number.isInteger(size.chunks) || size.chunks < 0) {
            throw new Error('chunks must be a whole number, 0 or more');
        }
        return size.chunks;
    }
    if (size.width === undefined && size.height === undefined) {
        return 1;
    }
    const tiles = Math.max(size.width ?? 0, size.height ?? 0);
    if (!(tiles > 0)) {
        throw new Error('width and height must be more than 0');
    }
    return Math.max(0, Math.ceil((Math.ceil(tiles / CHUNK) - 1) / 2));
};

export interface PrivateInstanceView {
    id: string;
    owner: string;
    bounds: Area;
}

const view = (owner: string, arena: Arena): PrivateInstanceView => ({ id: arena.instance.instanceId, owner, bounds: arena.bounds });

export class PrivateInstances {
    private readonly open = new Map<string, { owner: string; arena: Arena }>();

    /** Opens a copy of the place around `around` for the player and puts them in it, on that tile. */
    public create(player: Player, around: Position, size?: PrivateInstanceSize): PrivateInstanceView {
        const arena = openArena(player, { around, radiusChunks: radiusChunksFor(size) });
        const id = arena.instance.instanceId;
        this.open.set(id, { owner: player.username, arena });
        arena.onClose(() => this.open.delete(id));
        return view(player.username, arena);
    }

    /** Closes the copy, putting its owner back where they stood when it opened, and the NPCs spawned in it with it. */
    public close(id: string): { closed: string } {
        const entry = this.open.get(id);
        if (!entry) {
            throw new Error(`No open instance ${id}`);
        }
        entry.arena.close();
        return { closed: id };
    }

    public list(): PrivateInstanceView[] {
        return [...this.open.values()].map(({ owner, arena }) => view(owner, arena));
    }
}
