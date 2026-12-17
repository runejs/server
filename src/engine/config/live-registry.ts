import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import type { KeyRegistry } from '@engine/config/key-registry';

/**
 * A registry's live layer, kept beside the quest canon (`<canon>/registry/<kind>.json`), where a running server may
 * write even when the committed registry is read-only (docs/MODS.md#numbering).
 *
 * A running server gives numbers too (items added live, quest items). When a key committed in git and a key a running
 * server numbered hold the same number (the commit was made without the server's latest numbers), the live key keeps
 * it: saves and clients may hold it. The committed key, new to this server, moves to a free number, and the move is
 * recorded here; with it the server records the version and hash of the group it built from the moved numbers, so
 * clients are sent the changed group though the committed registry cannot record it. A writable build after a canon
 * pull applies the moves to the committed registry (the fold) and versions past what the live layer recorded.
 */
export interface LiveRegistryData {
    /** Committed keys a live key's number pushed elsewhere, with where they went. */
    moves: Record<string, number>;
    /** The group this server built with the moves applied, by group. */
    builds: Record<string, { version: number; hash: string }>;
}

export class LiveRegistry {
    private data: LiveRegistryData;

    private constructor(
        private readonly path: string | null,
        data?: LiveRegistryData,
    ) {
        this.data = { moves: { ...(data?.moves ?? {}) }, builds: { ...(data?.builds ?? {}) } };
    }

    public static load(path: string): LiveRegistry {
        const data = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as LiveRegistryData) : undefined;
        return new LiveRegistry(path, data);
    }

    /** A live layer that is never written: a test's, or a tool's. */
    public static inMemory(data?: LiveRegistryData): LiveRegistry {
        return new LiveRegistry(null, data);
    }

    public get moves(): Record<string, number> {
        return { ...this.data.moves };
    }

    public build(group: string): { version: number; hash: string } | undefined {
        return this.data.builds[group];
    }

    public move(key: string, id: number): void {
        this.data.moves[key] = id;
        this.save();
    }

    public setBuild(group: string, version: number, hash: string): void {
        this.data.builds[group] = { version, hash };
        this.save();
    }

    private save(): void {
        if (!this.path) {
            return;
        }
        mkdirSync(dirname(this.path), { recursive: true });
        const temporary = `${this.path}.tmp`;
        writeFileSync(temporary, `${JSON.stringify(this.data, null, 4)}\n`);
        renameSync(temporary, this.path);
    }
}

/** A kind's live layer file under the canon root. */
export const liveRegistryPath = (root: string, kind: string): string => join(root, 'registry', `${kind}.json`);

/**
 * Settles the committed registry against the numbers a running server gave (`live`, number to key): the recorded moves
 * first, then every new collision, where the committed key moves to the lowest number neither side holds and the move
 * is recorded. Returns the keys moved now. On a writable registry the moves are changes to save (the fold); on a
 * read-only one they stay in memory.
 */
export const settleLiveNumbers = <G extends string>(registry: KeyRegistry<G>, live: Map<number, string>, layer: LiveRegistry): string[] => {
    for (const [key, id] of Object.entries(layer.moves)) {
        if (registry.has(key) && registry.idOf(key) !== id) {
            registry.relocate(key, id);
        }
    }
    const movedNow: string[] = [];
    for (const [id, liveKey] of [...live].sort((a, b) => a[0] - b[0])) {
        const committedKey = registry.keyOf(id);
        if (committedKey === undefined || committedKey === liveKey) {
            continue;
        }
        const to = registry.lowestFree(undefined, other => live.has(other));
        registry.relocate(committedKey, to);
        // A read-only registry (the deployed server) records the move beside the canon; a writable one saves it as
        // its own, to commit (a checkout's canon copy is overwritten at the next pull)
        if (registry.readonly) {
            layer.move(committedKey, to);
        }
        movedNow.push(committedKey);
    }
    return movedNow;
};

/** A writable build's hint: hours since `canon.sh pull` last wrote its marker, or null when it never has. */
export const hoursSincePull = (root: string, now = Date.now()): number | null => {
    const marker = join(root, '.pulled');
    return existsSync(marker) ? (now - statSync(marker).mtimeMs) / 3_600_000 : null;
};
