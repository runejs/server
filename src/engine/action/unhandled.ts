import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { findItem } from '@engine/config/config-handler';
import { logger } from '@runejs/common';

/**
 * The catalogue of what players tried that nothing in the server handles: an option on an NPC, object, item or
 * player, one thing used on another, or a button of an interface. Every action pipe reports here when no hook matches, so the catalogue is
 * complete; it ranks by how many different players tried a thing, so one player clicking a door ten times does
 * not outrank five players trying it once. The builder seat reads it (the admin op `unhandled_actions`) to find
 * what is missing. Kept in a file beside the quest staging, so a restart keeps it.
 */

export type UnhandledKind =
    | 'npc'
    | 'object'
    | 'item'
    | 'item_on_item'
    | 'item_on_npc'
    | 'item_on_object'
    | 'ground_item'
    | 'item_on_ground_item'
    | 'player'
    | 'item_on_player'
    | 'button'
    | 'widget_option';

export interface UnhandledAction {
    kind: UnhandledKind;
    /** What was acted on: an NPC or item config key, an object id, `player`, or a button as `interface:component`. */
    target: string;
    /** What the player saw it called. */
    name: string;
    option?: string;
    /** The item used on the target, for the `item_on_*` kinds. */
    used?: string;
    at?: { x: number; y: number; level: number };
}

export interface UnhandledEntry extends UnhandledAction {
    key: string;
    count: number;
    /** The players who tried it, up to the first 50. */
    players: string[];
    first: number;
    last: number;
}

const PLAYERS_KEPT = 50;

const keyOf = (action: UnhandledAction): string => [action.kind, action.target, action.option ?? '', action.used ?? ''].join('|');

export class UnhandledLog {
    private readonly entries = new Map<string, UnhandledEntry>();

    public constructor(
        private readonly file: string | null,
        private readonly now: () => number = Date.now,
    ) {
        if (file && existsSync(file)) {
            for (const entry of JSON.parse(readFileSync(file, 'utf8')).entries as UnhandledEntry[]) {
                this.entries.set(entry.key, entry);
            }
        }
    }

    public record(player: string, action: UnhandledAction): UnhandledEntry {
        const key = keyOf(action);
        const now = this.now();
        const entry: UnhandledEntry = this.entries.get(key) ?? { ...action, key, count: 0, players: [], first: now, last: now };
        entry.count++;
        entry.last = now;
        if (action.at) {
            entry.at = action.at;
        }
        if (!entry.players.includes(player) && entry.players.length < PLAYERS_KEPT) {
            entry.players.push(player);
        }
        this.entries.set(key, entry);
        this.write();
        return entry;
    }

    /** The catalogue, most players first, then most tries, then most recent. */
    public ranked(limit = 100): UnhandledEntry[] {
        return [...this.entries.values()]
            .sort((a, b) => b.players.length - a.players.length || b.count - a.count || b.last - a.last)
            .slice(0, limit);
    }

    private write(): void {
        if (!this.file) {
            return;
        }
        mkdirSync(dirname(this.file), { recursive: true });
        writeFileSync(this.file, `${JSON.stringify({ entries: [...this.entries.values()] }, null, 4)}\n`);
    }
}

/**
 * Where the catalogue is kept: RUNEJS_UNHANDLED_LOG, else beside the quest staging. Unit tests keep it in memory.
 */
const logFile = (): string | null => {
    if (process.env.NODE_ENV === 'test') {
        return null;
    }
    return process.env.RUNEJS_UNHANDLED_LOG || join(process.env.RUNEJS_DQ_STAGING || '.dq-staging', 'unhandled-actions.json');
};

export const unhandledActions = new UnhandledLog(logFile());

/** Records what the player tried and nothing handled, and logs it for whoever reads the server's log. */
export const reportUnhandled = (player: { username: string }, action: UnhandledAction): void => {
    unhandledActions.record(player.username, action);
    const where = action.at ? ` @ ${action.at.x},${action.at.y},${action.at.level}` : '';
    logger.info(
        `Unhandled ${action.kind}: ${action.option ?? ''}${action.used ? ` ${action.used} on` : ''} ${action.name} (${action.target})${where}`,
    );
};

/** An item as the catalogue names it: its config key, or its id when no config has it. */
export const itemKey = (itemId: number): string => findItem(itemId)?.key ?? String(itemId);

/** What the player sees an item called. */
export const itemName = (itemId: number): string => findItem(itemId)?.name ?? `item ${itemId}`;
