import { existsSync, readFileSync, writeFileSync } from 'fs';
import { type ItemEdit, overlayConfig } from '@engine/config/item-edits';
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
        source[key] = overlayConfig(source[key], edit);
        folder.writeText(entry.file, `${JSON.stringify(source, null, 4)}\n`);
        files.add(entry.file);
        folded.push(key);
    }
    writeFileSync(editsPath, `${JSON.stringify({}, null, 4)}\n`);
    return { folded, files: [...files].sort() };
};
