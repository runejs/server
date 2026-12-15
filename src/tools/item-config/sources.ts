import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import { dirname, join, relative, sep } from 'path';
import { type ItemConfiguration, type ItemDetails, type ItemPresetConfiguration, loadItemConfigurations } from '@engine/config/item-config';
import { ItemRegistry } from '@engine/config/item-registry';
import type { CacheItem, CacheLookup, ConfiguredEntry, ScanResult, WikiItem, WikiSearchEntry } from './types';

/**
 * The places an item's facts come from: the config folder (which, since the import, is also what the client
 * sees), the registry that gives each key its id, and the OSRS wiki database. Each is read here and nowhere
 * else, so the commands only compose them.
 */

/**
 * The client-facing facts of a configured item, as the loader resolves them.
 */
const facts = (item: ItemDetails): CacheItem => ({
    gameId: item.gameId,
    key: item.key,
    name: item.definition.name,
    stackable: item.stackable,
    value: item.definition.value,
    members: item.members,
    tradable: item.tradable,
    widgetOptions: item.definition.widgetOptions,
    worldOptions: item.definition.worldOptions,
    bankNoteId: item.bankNoteId,
    bankNoteTemplate: item.bankNoteTemplate,
});

/**
 * Every configured item as the server's loader sees it, keyed by id and by key. The registry is read from
 * disk and never written here: a key the registry has not seen gets a provisional id for this look, and the
 * server assigns the real one when it boots.
 */
export class ConfiguredItems implements CacheLookup {
    private constructor(
        public readonly items: { [key: string]: ItemDetails },
        private readonly byId: Map<number, ItemDetails>,
        public readonly registry: ItemRegistry,
    ) {}

    public static async load(itemsDir: string, registryPath: string): Promise<ConfiguredItems> {
        const registry = existsSync(registryPath) ? ItemRegistry.load(registryPath) : new ItemRegistry();
        const { items } = await loadItemConfigurations(itemsDir, registry);
        const byId = new Map<number, ItemDetails>();
        for (const item of Object.values(items)) {
            byId.set(item.gameId, item);
        }
        return new ConfiguredItems(items, byId, registry);
    }

    public get(id: number): CacheItem | null {
        const item = this.byId.get(id);
        return item ? facts(item) : null;
    }

    public byKey(key: string): ItemDetails | null {
        return this.items[key] ?? this.items[`${key}:0`] ?? null;
    }

    public list(): CacheItem[] {
        return [...this.byId.values()].sort((a, b) => a.gameId - b.gameId).map(facts);
    }

    /**
     * Case-insensitive substring or regular expression match on the name or key; a numeric query is an id.
     */
    public search(query: string, limit: number): CacheItem[] {
        if (/^\d+$/.test(query)) {
            const item = this.get(Number(query));
            return item ? [item] : [];
        }
        let matcher: (text: string) => boolean;
        try {
            const pattern = new RegExp(query, 'i');
            matcher = text => pattern.test(text);
        } catch {
            const needle = query.toLowerCase();
            matcher = text => text.toLowerCase().includes(needle);
        }
        const hits: CacheItem[] = [];
        for (const item of this.list()) {
            if ((item.name && matcher(item.name)) || matcher(item.key)) {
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
 * The loader skips such a key at the top level and ignores it inside an item, and so does the scan.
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
 * Every key a scan defines as an item, variations included as `key:suffix`, with the file it lives in.
 */
export const configuredKeys = (scan: ScanResult): Map<string, ConfiguredEntry> => {
    const keys = new Map<string, ConfiguredEntry>();
    for (const entry of scan.items) {
        keys.set(entry.key, entry);
        for (const variation of entry.config.variations ?? []) {
            const key = variation.suffix ? `${entry.key}:${variation.suffix}` : entry.key;
            keys.set(key, { key, file: entry.file, config: variation, preset: false });
        }
    }
    return keys;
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
 * each id against the configured items before trusting it.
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
