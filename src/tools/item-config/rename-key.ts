import { ItemRegistry } from '@engine/config/item-registry';
import type { ConfigFolder } from './sources';
import { configuredKeys } from './sources';
import { KEY_PATTERN } from './validate';

/**
 * Gives a configured item a new key without changing its id: the registry entry is renamed, so are the derived
 * keys under it (`:noted`, `:stack_<n>`, variations), the entry moves under the new key in its file (or into
 * another file), and every `stack_variants` reference to it or its derived keys follows. The registry's rule that
 * an id never changes is kept; only the name changes. References in code, shops and other configs are not
 * touched: the result lists them so a person can.
 */

export interface RenameRequest {
    from: string;
    to: string;
    /** Move the entry into this file (relative to the items folder) instead of leaving it where it is. */
    file?: string;
}

export interface RenameResult {
    from: string;
    to: string;
    file: string;
    /** Every registry key renamed, derived keys included. */
    renamed: string[];
    /** Files rewritten, relative to the items folder. */
    files: string[];
}

/**
 * The keys that belong to an entry: itself, its note, its stack sizes, and its declared variations. A same-name
 * key such as `rs:shears:5603` is a separate item, not a derived one.
 */
const derivedOf = (key: string, candidate: string, variations: string[]): boolean =>
    candidate === key ||
    candidate === `${key}:noted` ||
    candidate.startsWith(`${key}:stack_`) ||
    variations.some(suffix => candidate === `${key}:${suffix}` || candidate === `${key}:${suffix}:noted`);

const renameDerived = (key: string, from: string, to: string): string => (key === from ? to : `${to}${key.slice(from.length)}`);

export const renameKey = (folder: ConfigFolder, registryPath: string, request: RenameRequest): RenameResult => {
    const { from, to } = request;
    if (!KEY_PATTERN.test(to)) {
        throw new Error(`Key ${to} must be rs: followed by lower-case snake case, with :suffix segments.`);
    }
    const scan = folder.scan();
    const keys = configuredKeys(scan);
    const entry = scan.items.find(item => item.key === from);
    if (!entry) {
        throw new Error(`${from} is not a top-level item key in any file.`);
    }
    if (keys.has(to) || scan.presets.some(preset => preset.key === to)) {
        throw new Error(`${to} is already in use.`);
    }

    const variations = (entry.config.variations ?? []).map(variation => variation.suffix);
    const registry = ItemRegistry.load(registryPath);
    const renamed = registry.keys().filter(key => derivedOf(from, key, variations));
    const data = registry.toJSON();
    for (const key of renamed) {
        const id = data.ids[key];
        delete data.ids[key];
        data.ids[renameDerived(key, from, to)] = id;
    }
    new ItemRegistry(data).save(registryPath);

    // The entry itself, then every reference to it or a derived key in any file's stack_variants.
    const targetFile = request.file ?? entry.file;
    const files = new Set<string>();
    const source = folder.read(entry.file);
    const config = source[from];
    delete source[from];
    if (targetFile === entry.file) {
        source[to] = config;
    } else {
        const target = folder.exists(targetFile) ? folder.read(targetFile) : {};
        target[to] = config;
        folder.writeText(targetFile, `${JSON.stringify(target, null, 4)}\n`);
        files.add(targetFile);
    }
    folder.writeText(entry.file, `${JSON.stringify(source, null, 4)}\n`);
    files.add(entry.file);

    for (const file of folder.files()) {
        if (!file.endsWith('.json')) {
            continue;
        }
        const text = folder.readText(file);
        let changed = text;
        for (const key of renamed) {
            changed = changed.split(`"${key}"`).join(`"${renameDerived(key, from, to)}"`);
        }
        if (changed !== text) {
            folder.writeText(file, changed);
            files.add(file);
        }
    }

    return {
        from,
        to,
        file: targetFile,
        renamed: renamed.map(key => `${key} -> ${renameDerived(key, from, to)}`),
        files: [...files].sort(),
    };
};
