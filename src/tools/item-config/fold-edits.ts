import { existsSync, readFileSync, writeFileSync } from 'fs';
import { type ItemAdditionsData, NOTED_SUFFIX } from '@engine/config/item-additions';
import { type ItemEdit, applyItemEdit } from '@engine/config/item-edits';
import { ItemRegistry } from '@engine/config/item-registry';
import type { ConfigFolder } from './sources';

export interface FoldResult {
    /** Keys whose edit is now in their config file, and gone from the edits file. */
    folded: string[];
    /** Files rewritten, relative to the items folder. */
    files: string[];
}

/**
 * `items fold-edits <item-edits.json>`: writes the live edits (pulled from the host with `canon.sh pull`) into the item
 * configs they change, laid over each entry exactly as the server lays them, and empties the edits file of them. The
 * next build then encodes what clients were sent; the server, seeing no edit left for those keys, sends nothing more.
 */
export const foldEdits = (folder: ConfigFolder, editsPath: string): FoldResult => {
    if (!existsSync(editsPath)) {
        throw new Error(`No edits file at ${editsPath}.`);
    }
    const edits = JSON.parse(readFileSync(editsPath, 'utf8')) as Record<string, ItemEdit>;
    const scan = folder.scan();
    const folded: string[] = [];
    const files = new Set<string>();
    for (const [key, edit] of Object.entries(edits)) {
        const entry = scan.items.find(item => item.key === key);
        if (!entry) {
            throw new Error(`${key} is not an item's own entry in any file; nothing was folded.`);
        }
        const source = folder.read(entry.file);
        source[key] = applyItemEdit(source[key], edit);
        folder.writeText(entry.file, `${JSON.stringify(source, null, 4)}\n`);
        files.add(entry.file);
        folded.push(key);
    }
    writeFileSync(editsPath, `${JSON.stringify({}, null, 4)}\n`);
    return { folded, files: [...files].sort() };
};

export interface FoldAdditionsResult {
    /** Keys whose config is now in an item file, with the id the registry now gives them (and their note). */
    folded: Record<string, number>;
    /** Files rewritten or made, relative to the items folder. */
    files: string[];
}

/**
 * `items fold-additions <item-additions.json>`: makes items added live (pulled from the host with `canon.sh pull`)
 * committed item data, which nothing does by itself. Each item's config goes into the file its addition names (made
 * if it does not exist), and the registry gives its key, and its note's, the id the server gave them, so the next
 * build encodes it where clients and saves already have it. The configs leave the additions file; the ids stay, as
 * a ledger's do. Run it before `fold-edits`: an edit to an added item is folded over the folded config.
 */
export const foldAdditions = (folder: ConfigFolder, registryPath: string, additionsPath: string): FoldAdditionsResult => {
    if (!existsSync(additionsPath)) {
        throw new Error(`No additions file at ${additionsPath}.`);
    }
    const data = JSON.parse(readFileSync(additionsPath, 'utf8')) as ItemAdditionsData;
    const registry = ItemRegistry.load(registryPath);
    const scan = folder.scan();
    for (const key of Object.keys(data.items ?? {})) {
        const entry = scan.items.find(item => item.key === key);
        if (entry) {
            throw new Error(`${key} is already defined in ${entry.file}; nothing was folded.`);
        }
    }
    const folded: Record<string, number> = {};
    const files = new Set<string>();
    for (const [key, addition] of Object.entries(data.items ?? {})) {
        const source = folder.exists(addition.file) ? folder.read(addition.file) : {};
        source[key] = addition.config;
        folder.writeText(addition.file, `${JSON.stringify(source, null, 4)}\n`);
        files.add(addition.file);
        for (const each of [key, `${key}${NOTED_SUFFIX}`]) {
            const id = data.ids[each];
            if (id !== undefined) {
                registry.seed(each, id);
                folded[each] = id;
            }
        }
    }
    registry.save(registryPath);
    writeFileSync(additionsPath, `${JSON.stringify({ ...data, items: {} }, null, 4)}\n`);
    return { folded, files: [...files].sort() };
};
