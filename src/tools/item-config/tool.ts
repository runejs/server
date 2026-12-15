import { type FoldAdditionsResult, type FoldResult, foldAdditions, foldEdits } from './fold-edits';
import { existsSync, readFileSync } from 'fs';
import { ItemRegistry } from '@engine/config/item-registry';
import { join } from 'path';
import type { ItemDetails, WeaponAnimations, WeaponStyle } from '@engine/config/item-config';
import { type Draft, draftItem } from './draft';
import { type ImportSummary, importCache } from './import-cache';
import { type RenameRequest, type RenameResult, renameKey } from './rename-key';
import { ConfigFolder, ConfiguredItems, WikiSource, configuredKeys } from './sources';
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
    key: string;
    name: string;
    members: boolean;
    stackable: boolean;
    value?: number;
    file: string | null;
}

export interface Inspection {
    id: number | null;
    key: string | null;
    /** The client-facing facts the loader resolves from the cache block. */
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
    private readonly registryPath: string;
    private readonly cacheDir: string;

    public constructor(options: ToolOptions) {
        this.folder = new ConfigFolder(join(options.serverRoot, 'data', 'config', 'items'));
        this.wiki = new WikiSource(join(options.serverRoot, '.cache', 'osrsreboxed'));
        this.combatStylesPath = join(options.serverRoot, 'data', 'config', 'combat-styles.json');
        this.registryPath = join(options.serverRoot, 'data', 'config', 'item-registry.json');
        this.cacheDir = options.cacheDir ?? join(options.serverRoot, 'cache');
    }

    public async search(query: string, limit = 25): Promise<SearchHit[]> {
        const keys = configuredKeys(this.folder.scan());
        const configured = await this.configured();
        return configured.search(query, limit).map(item => ({
            id: item.gameId,
            key: item.key,
            name: item.name ?? '',
            members: Boolean(item.members),
            stackable: Boolean(item.stackable),
            value: item.value,
            file: keys.get(item.key)?.file ?? keys.get(item.key.replace(/:noted$/, ''))?.file ?? null,
        }));
    }

    public async inspect(item: number | string, options: { wiki?: boolean } = {}): Promise<Inspection> {
        const scan = this.folder.scan();
        const configured = await this.configured();
        const details =
            typeof item === 'number' ? (configured.get(item) ? configured.byKey(configured.get(item)!.key) : null) : configured.byKey(item);
        const key = details?.key ?? (typeof item === 'string' ? item : null);
        const id = details?.gameId ?? (typeof item === 'number' ? item : null);
        return {
            id,
            key,
            cache: id !== null ? configured.get(id) : null,
            config: key ? this.findEntry(scan, key) : null,
            resolved: details,
            ...(options.wiki && id !== null ? { wiki: await this.wiki.item(id) } : {}),
        };
    }

    public async draft(id: number, options: { key?: string; extends?: string | string[] } = {}): Promise<Draft> {
        const wiki = await this.wiki.item(id);
        if (!wiki) {
            throw new Error(`The wiki database has no item ${id}.`);
        }
        const scan = this.folder.scan();
        const configured = await this.configured();
        const facts = configured.get(id);
        const entry = facts ? this.findEntry(scan, facts.key) : null;
        return draftItem({
            wiki,
            cache: facts,
            existing: entry ? [{ key: entry.key, file: entry.file, config: entry.config }] : [],
            styleAnimations: style => this.styleAnimations(scan, style),
            key: options.key,
            extends: options.extends,
        });
    }

    /**
     * The one-time import of the 435 cache into config; see import-cache.ts. Refuses to run twice: once a
     * registry exists, the config is the source of truth.
     */
    public importCache(): ImportSummary {
        if (existsSync(this.registryPath)) {
            throw new Error(`${this.registryPath} exists; the cache has already been imported.`);
        }
        return importCache({ cacheDir: this.cacheDir, folder: this.folder, registryPath: this.registryPath });
    }

    /**
     * `duplicate` is the wiki's own flag for a record that repeats another item's name, such as the heraldic
     * kiteshields; the one hit without it is the item a name usually means.
     */
    public async searchWiki(query: string, limit = 25): Promise<{ id: number; name: string; inCache: boolean; duplicate: boolean }[]> {
        const needle = query.toLowerCase();
        const configured = await this.configured();
        const hits: { id: number; name: string; inCache: boolean; duplicate: boolean }[] = [];
        for (const entry of await this.wiki.index()) {
            if (entry.name.toLowerCase().includes(needle)) {
                hits.push({ id: entry.id, name: entry.name, inCache: configured.get(entry.id) !== null, duplicate: entry.duplicate });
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

    public foldEdits(editsPath: string): FoldResult {
        return foldEdits(this.folder, editsPath);
    }

    public foldAdditions(additionsPath: string): FoldAdditionsResult {
        return foldAdditions(this.folder, this.registryPath, additionsPath);
    }

    public rename(request: RenameRequest): RenameResult {
        return renameKey(this.folder, this.registryPath, request);
    }

    public validate(): { findings: Finding[]; files: number; items: number; presets: number } {
        const scan = this.folder.scan();
        const combatStyles = JSON.parse(readFileSync(this.combatStylesPath, 'utf8')) as CombatStyles;
        const registry = existsSync(this.registryPath) ? ItemRegistry.load(this.registryPath) : new ItemRegistry();
        return {
            findings: validateScan(scan, registry, combatStyles),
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

    /**
     * Every configured item as the loader resolves it, read afresh each time so an edit made by hand is seen.
     */
    private configured(): Promise<ConfiguredItems> {
        return ConfiguredItems.load(this.folder.root, this.registryPath);
    }

    private findEntry(scan: ScanResult, key: string): ConfiguredEntry | null {
        return configuredKeys(scan).get(key) ?? configuredKeys(scan).get(key.replace(/:noted$/, '')) ?? null;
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
