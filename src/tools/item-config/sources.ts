import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import { dirname, join, relative, sep } from 'path';
import type { ItemConfiguration, ItemPresetConfiguration } from '@engine/config/item-config';
import { Filestore, type ItemConfig, type ItemStore } from '@runejs/filestore';
import type { CacheItem, CacheLookup, ConfiguredEntry, ScanResult, WikiItem, WikiSearchEntry } from './types';

/**
 * The three places an item's facts come from: the game cache, the server's config folder, and the OSRS wiki
 * database. Each is read here and nowhere else, so the commands only compose them.
 */

/**
 * The cache record without its model, colour and rendering tables, which an author never needs to see.
 */
const facts = (item: ItemConfig): CacheItem => ({
    gameId: item.gameId,
    name: item.name,
    stackable: item.stackable,
    value: item.value,
    members: item.members,
    tradable: item.tradable,
    widgetOptions: item.widgetOptions,
    worldOptions: item.worldOptions,
    bankNoteId: item.bankNoteId,
    bankNoteTemplate: item.bankNoteTemplate,
});

export class CacheItems implements CacheLookup {
    private readonly store: ItemStore;
    private all: CacheItem[] | null = null;

    public constructor(cacheDir: string) {
        // The item archive needs no map keys. An empty table stops the filestore from reading cache/map-keys.json,
        // which this checkout does not have; the game server passes the xtea regions instead.
        this.store = new Filestore(cacheDir, { xteas: {} }).configStore.itemStore;
    }

    public get(id: number): CacheItem | null {
        try {
            const item = this.store.getItem(id);
            return item && item.name !== null && item.name !== 'null' ? facts(item) : null;
        } catch {
            return null;
        }
    }

    public list(): CacheItem[] {
        if (!this.all) {
            this.all = this.store
                .decodeItemStore()
                .filter(item => item.name !== null && item.name !== 'null')
                .map(facts);
        }
        return this.all;
    }

    /**
     * Case-insensitive substring or regular expression match on the cache name; a numeric query is an id.
     */
    public search(query: string, limit: number): CacheItem[] {
        if (/^\d+$/.test(query)) {
            const item = this.get(Number(query));
            return item ? [item] : [];
        }
        let matcher: (name: string) => boolean;
        try {
            const pattern = new RegExp(query, 'i');
            matcher = name => pattern.test(name);
        } catch {
            const needle = query.toLowerCase();
            matcher = name => name.toLowerCase().includes(needle);
        }
        const hits: CacheItem[] = [];
        for (const item of this.list()) {
            if (item.name && matcher(item.name)) {
                hits.push(item);
                if (hits.length >= limit) {
                    break;
                }
            }
        }
        return hits;
    }
}

/**
 * JSON has no comments, so a key starting with three underscores is one: `"___animations": "not yet watched"`.
 * The loader skips such a key at the top level (no game_id) and ignores it inside an item, and so does the scan.
 */
export const isComment = (key: string): boolean => key.startsWith('___');

/**
 * data/config/items as files. The server's loader flattens every file into one map and keeps the last definition
 * of a repeated key without a word; this scanner keeps the file each entry came from so duplicates can be reported.
 */
export class ConfigFolder {
    public constructor(public readonly root: string) {}

    public files(): string[] {
        return walk(this.root)
            .map(path => relative(this.root, path).split(sep).join('/'))
            .sort();
    }

    public path(file: string): string {
        if (!file.endsWith('.json') || file.split('/').includes('..') || file.startsWith('/')) {
            throw new Error(`Config files are .json paths relative to ${this.root}; got ${file}.`);
        }
        return join(this.root, file);
    }

    public scan(): ScanResult {
        const result: ScanResult = { items: [], presets: [], problems: [] };
        for (const file of this.files()) {
            if (!file.endsWith('.json')) {
                result.problems.push({
                    file,
                    message: 'Not a JSON file. The server loader tries to parse every file in this folder and logs an error at startup.',
                });
                continue;
            }
            let parsed: Record<string, unknown>;
            try {
                parsed = this.read(file);
            } catch (error) {
                result.problems.push({ file, message: `Does not parse as strict JSON: ${(error as Error).message}` });
                continue;
            }
            for (const [key, value] of Object.entries(parsed)) {
                if (isComment(key)) {
                    continue;
                }
                if (key === 'presets') {
                    for (const [presetKey, preset] of Object.entries(value as ItemPresetConfiguration)) {
                        result.presets.push({ key: presetKey, file, config: preset, preset: true });
                    }
                } else {
                    result.items.push({ key, file, config: value as ItemConfiguration, preset: false });
                }
            }
        }
        return result;
    }

    /**
     * Strict JSON, as the server's loader uses JSON.parse too.
     */
    public read(file: string): Record<string, unknown> {
        return JSON.parse(readFileSync(this.path(file), 'utf8'));
    }

    public exists(file: string): boolean {
        return existsSync(this.path(file));
    }

    public readText(file: string): string {
        return readFileSync(this.path(file), 'utf8');
    }

    public writeText(file: string, text: string): void {
        const path = this.path(file);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, text);
    }
}

/**
 * Every game id a scan configures, with the keys that claim it. Variations count under `key:suffix`.
 */
export const gameIdOwners = (scan: ScanResult): Map<number, { key: string; file: string }[]> => {
    const owners = new Map<number, { key: string; file: string }[]>();
    const claim = (gameId: number | undefined, key: string, file: string) => {
        if (gameId === undefined) {
            return;
        }
        const list = owners.get(gameId) ?? [];
        list.push({ key, file });
        owners.set(gameId, list);
    };
    for (const { key, file, config } of scan.items) {
        claim(config.game_id, key, file);
        for (const variation of config.variations ?? []) {
            claim(variation.game_id, variation.suffix ? `${key}:${variation.suffix}` : key, file);
        }
    }
    return owners;
};

const walk = (dir: string): string[] => {
    if (!existsSync(dir)) {
        return [];
    }
    const paths: string[] = [];
    for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) {
            paths.push(...walk(path));
        } else {
            paths.push(path);
        }
    }
    return paths;
};

const WIKI_BASE_URL = 'https://raw.githubusercontent.com/0xNeffarion/osrsreboxed-db/master/docs';
const INDEX_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * The osrsreboxed-db item records, fetched once and kept on disk: an item never changes, the search index is
 * refreshed daily. OSRS shares ids with the 2006-era cache only for items that existed then; the draft checks
 * each id against the cache before trusting it.
 */
export class WikiSource {
    public constructor(
        private readonly cacheDir: string,
        private readonly baseUrl: string = WIKI_BASE_URL,
    ) {}

    public async index(): Promise<WikiSearchEntry[]> {
        const text = await this.cached('items-search.json', INDEX_MAX_AGE_MS);
        if (!text) {
            throw new Error('Could not fetch the osrsreboxed item index.');
        }
        return Object.values(JSON.parse(text) as Record<string, WikiSearchEntry>).filter(entry => entry.type === 'normal');
    }

    public async item(id: number): Promise<WikiItem | null> {
        const text = await this.cached(`items-json/${id}.json`);
        return text ? (JSON.parse(text) as WikiItem) : null;
    }

    private async cached(path: string, maxAgeMs = Number.POSITIVE_INFINITY): Promise<string | null> {
        const local = join(this.cacheDir, path);
        if (existsSync(local) && Date.now() - statSync(local).mtimeMs < maxAgeMs) {
            return readFileSync(local, 'utf8');
        }
        const response = await fetch(`${this.baseUrl}/${path}`);
        if (response.status === 404) {
            return null;
        }
        if (!response.ok) {
            throw new Error(`osrsreboxed returned ${response.status} for ${path}.`);
        }
        const text = await response.text();
        mkdirSync(dirname(local), { recursive: true });
        writeFileSync(local, text);
        return text;
    }
}
