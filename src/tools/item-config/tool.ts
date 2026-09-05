import { readFileSync } from 'fs';
import { join } from 'path';
import { type ItemDetails, type WeaponAnimations, type WeaponStyle, loadItemConfigurations } from '@engine/config/item-config';
import { type Draft, draftItem } from './draft';
import { CacheItems, ConfigFolder, WikiSource, gameIdOwners } from './sources';
import type { CacheItem, CombatStyles, ConfiguredEntry, ScanResult, WikiItem } from './types';
import { type Finding, validateScan } from './validate';
import { type WriteRequest, type WriteResult, writeItem } from './writer';

/**
 * The item-config tool: one method per thing an author does while filling data/config/items, shared by the CLI
 * and the MCP server. Each method reads the folder afresh, so an edit made by hand between two calls is seen.
 */

export interface ToolOptions {
    /** The server checkout; data/config and the cache are found under it. */
    serverRoot: string;
    cacheDir?: string;
}

export interface SearchHit {
    id: number;
    name: string;
    members: boolean;
    stackable: boolean;
    value?: number;
    configured: { key: string; file: string }[];
}

export interface Inspection {
    id: number | null;
    key: string | null;
    cache: CacheItem | null;
    /** The entry as written in its file, with the file. */
    config: ConfiguredEntry | null;
    /** What the server's loader makes of it after presets and variations. */
    resolved: ItemDetails | null;
    wiki?: WikiItem | null;
}

export class ItemConfigTool {
    private readonly folder: ConfigFolder;
    private readonly wiki: WikiSource;
    private readonly combatStylesPath: string;
    private readonly cacheDir: string;
    private cacheItems: CacheItems | null = null;

    public constructor(options: ToolOptions) {
        this.folder = new ConfigFolder(join(options.serverRoot, 'data', 'config', 'items'));
        this.wiki = new WikiSource(join(options.serverRoot, '.cache', 'osrsreboxed'));
        this.combatStylesPath = join(options.serverRoot, 'data', 'config', 'combat-styles.json');
        this.cacheDir = options.cacheDir ?? join(options.serverRoot, 'cache');
    }

    public search(query: string, limit = 25): SearchHit[] {
        const owners = gameIdOwners(this.folder.scan());
        return this.cache.search(query, limit).map(item => ({
            id: item.gameId,
            name: item.name ?? '',
            members: Boolean(item.members),
            stackable: Boolean(item.stackable),
            value: item.value,
            configured: owners.get(item.gameId) ?? [],
        }));
    }

    public async inspect(item: number | string, options: { wiki?: boolean } = {}): Promise<Inspection> {
        const scan = this.folder.scan();
        const owners = gameIdOwners(scan);
        let id: number | null = typeof item === 'number' ? item : null;
        let key: string | null = typeof item === 'string' ? item : null;
        if (id !== null && key === null) {
            key = owners.get(id)?.[0]?.key ?? null;
        }
        const config = key ? this.findEntry(scan, key) : null;
        if (id === null && config) {
            // A variation key (rs:x:suffix) owns its own id; the base entry's id is the fallback for the base key.
            id = this.variationId(scan, key as string) ?? config.config.game_id ?? null;
        }
        const loaded = await loadItemConfigurations(this.folder.root);
        return {
            id,
            key,
            cache: id !== null ? this.cache.get(id) : null,
            config,
            resolved: key ? (loaded.items[key] ?? loaded.items[`${key}:0`] ?? null) : null,
            ...(options.wiki && id !== null ? { wiki: await this.wiki.item(id) } : {}),
        };
    }

    public async draft(id: number, options: { key?: string; extends?: string | string[] } = {}): Promise<Draft> {
        const wiki = await this.wiki.item(id);
        if (!wiki) {
            throw new Error(`The wiki database has no item ${id}.`);
        }
        const scan = this.folder.scan();
        return draftItem({
            wiki,
            cache: this.cache.get(id),
            existing: gameIdOwners(scan).get(id) ?? [],
            styleAnimations: style => this.styleAnimations(scan, style),
            key: options.key,
            extends: options.extends,
        });
    }

    /**
     * `duplicate` is the wiki's own flag for a record that repeats another item's name, such as the heraldic
     * kiteshields; the one hit without it is the item a name usually means.
     */
    public async searchWiki(query: string, limit = 25): Promise<{ id: number; name: string; inCache: boolean; duplicate: boolean }[]> {
        const needle = query.toLowerCase();
        const hits: { id: number; name: string; inCache: boolean; duplicate: boolean }[] = [];
        for (const entry of await this.wiki.index()) {
            if (entry.name.toLowerCase().includes(needle)) {
                hits.push({ id: entry.id, name: entry.name, inCache: this.cache.get(entry.id) !== null, duplicate: entry.duplicate });
                if (hits.length >= limit) {
                    break;
                }
            }
        }
        return hits;
    }

    public write(request: WriteRequest): WriteResult {
        return writeItem(this.folder, this.folder.scan(), request);
    }

    public validate(): { findings: Finding[]; files: number; items: number; presets: number } {
        const scan = this.folder.scan();
        const combatStyles = JSON.parse(readFileSync(this.combatStylesPath, 'utf8')) as CombatStyles;
        return {
            findings: validateScan(scan, this.cache, combatStyles),
            files: this.folder.files().length,
            items: scan.items.length,
            presets: scan.presets.length,
        };
    }

    public presets(): (ConfiguredEntry & { usedBy: string[] })[] {
        const scan = this.folder.scan();
        return scan.presets.map(preset => ({
            ...preset,
            usedBy: scan.items.filter(item => [item.config.extends ?? []].flat().includes(preset.key)).map(item => item.key),
        }));
    }

    public files(): { file: string; items: number; presets: number }[] {
        const scan = this.folder.scan();
        return this.folder.files().map(file => ({
            file,
            items: scan.items.filter(item => item.file === file).length,
            presets: scan.presets.filter(preset => preset.file === file).length,
        }));
    }

    private get cache(): CacheItems {
        if (!this.cacheItems) {
            this.cacheItems = new CacheItems(this.cacheDir);
        }
        return this.cacheItems;
    }

    private findEntry(scan: ScanResult, key: string): ConfiguredEntry | null {
        const base = key.split(':').slice(0, 2).join(':');
        return scan.items.find(item => item.key === key) ?? scan.items.find(item => item.key === base) ?? null;
    }

    private variationId(scan: ScanResult, key: string): number | null {
        for (const [id, owners] of gameIdOwners(scan)) {
            if (owners.some(owner => owner.key === key)) {
                return id;
            }
        }
        return null;
    }

    /**
     * The animations most configured weapons of this style share, so a new one starts from what is already
     * in use rather than from nothing.
     */
    private styleAnimations(scan: ScanResult, style: WeaponStyle): { source: string; animations: WeaponAnimations } | null {
        const tally = new Map<string, { count: number; source: string }>();
        for (const item of scan.items) {
            const weapon = item.config.equipment_data?.weapon_info;
            if (weapon?.style === style && weapon.animations) {
                const serialised = JSON.stringify(weapon.animations);
                const entry = tally.get(serialised) ?? { count: 0, source: item.key };
                entry.count += 1;
                tally.set(serialised, entry);
            }
        }
        const best = [...tally.entries()].sort((a, b) => b[1].count - a[1].count)[0];
        return best ? { source: best[1].source, animations: JSON.parse(best[0]) } : null;
    }
}
