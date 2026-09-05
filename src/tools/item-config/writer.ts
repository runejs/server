import type { ItemConfiguration } from '@engine/config/item-config';
import { type ConfigFolder, gameIdOwners } from './sources';
import type { ScanResult } from './types';

/**
 * Puts one item or preset into a config file. A new item is spliced in before the file's closing brace so the
 * rest of the file keeps its formatting; replacing an item or adding a preset rewrites the file with four-space
 * JSON, which is how biome formats these files anyway.
 */

export interface WriteRequest {
    file: string;
    key: string;
    config: ItemConfiguration;
    preset?: boolean;
    replace?: boolean;
    /** Write even though another key already has this game id. */
    allowDuplicateId?: boolean;
}

export interface WriteResult {
    file: string;
    key: string;
    created: boolean;
    replaced: boolean;
    /** True when the whole file was re-serialised rather than spliced. */
    reformatted: boolean;
}

const INDENT = 4;
const KEY_PATTERN = /^rs:[a-z0-9_]+$/;

export const writeItem = (folder: ConfigFolder, scan: ScanResult, request: WriteRequest): WriteResult => {
    const { file, key, config } = request;
    if (!KEY_PATTERN.test(key)) {
        throw new Error(`Key ${key} must be rs: followed by lower-case snake case.`);
    }
    if (typeof config !== 'object' || config === null || Array.isArray(config)) {
        throw new Error('The config must be an object.');
    }

    const owner = [...scan.items, ...scan.presets].find(entry => entry.key === key);
    if (owner && !request.replace) {
        throw new Error(`${key} is already defined in ${owner.file}. Pass replace to overwrite it.`);
    }
    if (owner && owner.file !== file) {
        throw new Error(`${key} is defined in ${owner.file}, not ${file}; replace it there.`);
    }
    if (owner && owner.preset !== Boolean(request.preset)) {
        throw new Error(`${key} is ${owner.preset ? 'a preset' : 'an item'}; the request says otherwise.`);
    }
    if (!request.preset && config.game_id !== undefined && !request.allowDuplicateId) {
        const others = (gameIdOwners(scan).get(config.game_id) ?? []).filter(entry => entry.key !== key);
        if (others.length) {
            const names = others.map(entry => `${entry.key} (${entry.file})`).join(', ');
            throw new Error(`Game id ${config.game_id} already belongs to ${names}. Pass allowDuplicateId if that is intended.`);
        }
    }

    const exists = folder.exists(file);
    const document = exists ? folder.read(file) : {};

    if (request.preset) {
        const presets = (document.presets as Record<string, ItemConfiguration> | undefined) ?? {};
        presets[key] = config;
        // Presets come first in a file so that a reader meets them before the items that extend them.
        const rest = Object.fromEntries(Object.entries(document).filter(([name]) => name !== 'presets'));
        folder.writeText(file, serialise({ presets, ...rest }));
        return { file, key, created: !exists, replaced: Boolean(owner), reformatted: true };
    }

    if (owner || !exists) {
        document[key] = config;
        folder.writeText(file, serialise(document));
        return { file, key, created: !exists, replaced: Boolean(owner), reformatted: exists };
    }

    folder.writeText(file, splice(folder.readText(file), key, config));
    folder.read(file); // Throws if the splice produced something the loader cannot parse.
    return { file, key, created: false, replaced: false, reformatted: false };
};

const serialise = (document: Record<string, unknown>): string => `${JSON.stringify(document, null, INDENT)}\n`;

const splice = (text: string, key: string, config: ItemConfiguration): string => {
    const close = text.lastIndexOf('}');
    if (close < 0) {
        throw new Error('The file has no closing brace.');
    }
    const head = text.slice(0, close).replace(/\s+$/, '');
    const empty = /^\{$/.test(head.trim());
    const entry = JSON.stringify({ [key]: config }, null, INDENT)
        .slice(1, -1)
        .replace(/^\n|\n$/g, '');
    return `${head}${empty ? '' : ','}\n${entry}\n}\n`;
};
