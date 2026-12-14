import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import { z } from 'zod';
import type { Area, World } from './schema';

/**
 * What players do in a quest's areas, recorded for the keeper and never answered on the spot; the director wakes
 * the keeper when something becomes a signal. Anything done to an NPC outside the cast (talking to it, using an item
 * on it, killing it) signals every time it happens again: the keeper weighs every such NPC. Objects and the rest
 * signal only once enough separate play sessions repeat them (clicking one thing five times is one session), since
 * which objects matter, and where, is the keeper's decision and most of them should stay ordinary.
 *
 * Activity just outside an area is recorded too, marked `inside: false`: it is how the keeper sees that players go
 * further than the area reaches, and redraws it.
 */

/**
 * `npc`: an option on an NPC outside the cast. `object`: an option on an object. `use`: an item used on an NPC or
 * an object. `pickup` and `drop`: items on the ground. `kill`: an NPC outside the cast killed. `pass`: an option that
 * only moves the player (doors, stairs). `visit`: the player stood in a chunk.
 */
export const ObservationKind = z.enum(['npc', 'object', 'use', 'pickup', 'drop', 'kill', 'pass', 'visit']);
export type ObservationKind = z.infer<typeof ObservationKind>;

const Tile = z.strictObject({ x: z.int(), y: z.int(), level: z.int() });
export type Tile = z.infer<typeof Tile>;

export interface Observation {
    kind: ObservationKind;
    /** An NPC or item config key, an object id, or `chunk:<x>,<y>,<level>` for a visit. */
    target: string;
    /** What the player saw it called. */
    name: string;
    option?: string;
    /** The item used, for `use`. */
    item?: string;
    at: Tile;
}

const Settled = z.strictObject({
    /** The sessions counted when the keeper settled it: it signals again only after as many more. */
    sessions: z.int(),
    /** The times counted when the keeper settled it: an NPC signals again on the next one. */
    count: z.int().optional(),
    verdict: z.enum(['ignored', 'acted']),
    note: z.string(),
    at: z.number(),
});

const Entry = z.strictObject({
    key: z.string(),
    area: z.string(),
    inside: z.boolean(),
    kind: ObservationKind,
    target: z.string(),
    name: z.string(),
    option: z.string().optional(),
    item: z.string().optional(),
    count: z.int(),
    sessions: z.array(z.string()),
    players: z.array(z.string()),
    /** The quest acts the players were in. */
    acts: z.array(z.int()),
    first: z.number(),
    last: z.number(),
    /** Where it last happened. */
    at: Tile,
    settled: Settled.optional(),
});
export type ObservationEntry = z.infer<typeof Entry>;

const LogFile = z.strictObject({ entries: z.array(Entry) });

/** How far outside an area activity still counts, as `inside: false`: two chunks. */
export const AREA_MARGIN = 16;

/** Sessions that must repeat something before the keeper hears of it, unless the world says otherwise. */
export const DEFAULT_SIGNAL_AFTER = 2;

/** Options that only take the player somewhere: recorded as `pass`, which never signals. */
const PASSING = new Set(['open', 'close', 'climb-up', 'climb-down', 'climb', 'go-through', 'enter', 'exit', 'walk-across']);

export const objectKind = (option: string): ObservationKind => (PASSING.has(option) ? 'pass' : 'object');

/** Never signal on their own: walking through doors, and standing inside the area. */
const signals = (entry: ObservationEntry): boolean => entry.kind !== 'pass' && !(entry.kind === 'visit' && entry.inside);

const inArea = (area: Area, tile: Tile, margin: number): boolean =>
    tile.x >= area.from.x - margin &&
    tile.x <= area.to.x + margin &&
    tile.y >= area.from.y - margin &&
    tile.y <= area.to.y + margin &&
    (!area.levels || area.levels.includes(tile.level));

/** The area a tile is in, or near enough to count as outside it; an area the tile is inside wins. */
export const areaAt = (world: World, tile: Tile): { area: Area; inside: boolean } | null => {
    const inside = world.areas.find(area => inArea(area, tile, 0));
    if (inside) {
        return { area: inside, inside: true };
    }
    const near = world.areas.find(area => inArea(area, tile, AREA_MARGIN));
    return near ? { area: near, inside: false } : null;
};

/** The 8 by 8 chunk a tile is in, as a visit target. */
export const chunkTarget = (tile: Tile): string => `chunk:${tile.x >> 3},${tile.y >> 3},${tile.level}`;

const entryKey = (area: string, inside: boolean, observation: Observation): string =>
    [area, inside ? 'in' : 'out', observation.kind, observation.target, observation.option ?? '', observation.item ?? ''].join('|');

/** Sessions counted since the keeper last settled the entry, or in all if it never has. */
export const freshSessions = (entry: ObservationEntry): number => entry.sessions.length - (entry.settled?.sessions ?? 0);

/** Done to an NPC outside the cast: a config key target (objects are ids, items are picked up or dropped). */
const toNpc = (entry: ObservationEntry): boolean => ['npc', 'use', 'kill'].includes(entry.kind) && entry.target.startsWith('rs:');

/** NPCs signal on every new interaction since the keeper settled them; the rest once `after` new sessions repeat them. */
const isSignal = (entry: ObservationEntry, after: number): boolean => {
    if (!signals(entry)) {
        return false;
    }
    if (toNpc(entry)) {
        return entry.count > (entry.settled?.count ?? 0);
    }
    return freshSessions(entry) >= after;
};

export interface Signal {
    quest: string;
    entry: ObservationEntry;
}

/** The observation log of every quest, one file per quest: `<staging>/<quest>/observations.json`. */
export class ObservationLog {
    private readonly logs = new Map<string, Map<string, ObservationEntry>>();

    public constructor(
        private readonly fileFor: (questId: string) => string,
        private readonly now: () => number = Date.now,
    ) {}

    public record(
        questId: string,
        world: World,
        player: string,
        session: string,
        act: number,
        observation: Observation,
    ): ObservationEntry | null {
        const hit = areaAt(world, observation.at);
        if (!hit) {
            return null;
        }

        const entries = this.entriesOf(questId);
        const key = entryKey(hit.area.id, hit.inside, observation);
        const now = this.now();
        const entry: ObservationEntry = entries.get(key) ?? {
            key,
            area: hit.area.id,
            inside: hit.inside,
            kind: observation.kind,
            target: observation.target,
            name: observation.name,
            ...(observation.option ? { option: observation.option } : {}),
            ...(observation.item ? { item: observation.item } : {}),
            count: 0,
            sessions: [],
            players: [],
            acts: [],
            first: now,
            last: now,
            at: observation.at,
        };

        entry.count++;
        entry.last = now;
        entry.at = observation.at;
        const added = !entry.sessions.includes(session);
        if (added) {
            entry.sessions.push(session);
        }
        if (!entry.players.includes(player)) {
            entry.players.push(player);
        }
        if (!entry.acts.includes(act)) {
            entry.acts.push(act);
            entry.acts.sort((a, b) => a - b);
        }
        entries.set(key, entry);

        // Another click by the same session changes nothing the keeper decides on, except for an NPC, which signals
        // on every interaction.
        if (added || entry.count === 1 || toNpc(entry)) {
            this.write(questId);
        }
        return entry;
    }

    /** Everything recorded for the quest, most sessions first. */
    public entries(questId: string): ObservationEntry[] {
        return [...this.entriesOf(questId).values()].sort((a, b) => b.sessions.length - a.sessions.length || b.last - a.last);
    }

    /**
     * What the keeper should look at: an NPC interaction it has not seen yet, or anything else repeated in at least
     * `signalAfter` sessions since it last settled it.
     */
    public signals(questId: string, world: World): Signal[] {
        const after = world.signalAfter ?? DEFAULT_SIGNAL_AFTER;
        return this.entries(questId)
            .filter(entry => isSignal(entry, after))
            .map(entry => ({ quest: questId, entry }));
    }

    /** The keeper has looked at an entry: it stays quiet until as many new sessions repeat it again. */
    public settle(questId: string, key: string, verdict: 'ignored' | 'acted', note: string): ObservationEntry {
        const entry = this.entriesOf(questId).get(key);
        if (!entry) {
            throw new Error(`no observation ${key} in ${questId}`);
        }
        entry.settled = { sessions: entry.sessions.length, count: entry.count, verdict, note, at: this.now() };
        this.write(questId);
        return entry;
    }

    private entriesOf(questId: string): Map<string, ObservationEntry> {
        let entries = this.logs.get(questId);
        if (!entries) {
            entries = new Map();
            const file = this.fileFor(questId);
            if (existsSync(file)) {
                for (const entry of LogFile.parse(JSON.parse(readFileSync(file, 'utf8'))).entries) {
                    entries.set(entry.key, entry);
                }
            }
            this.logs.set(questId, entries);
        }
        return entries;
    }

    private write(questId: string): void {
        const file = this.fileFor(questId);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, `${JSON.stringify({ entries: [...this.entriesOf(questId).values()] }, null, 4)}\n`);
    }
}
