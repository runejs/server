import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { isModNamespace } from '@engine/config/item-additions';
import { isVersion, isVersionRange, satisfies } from '@engine/mods/version';
import { z } from 'zod';

/**
 * A mod (docs/MODS.md): a folder `mods/<namespace>/` with a `mod.json`, its content keyed `<namespace>:…` beside the
 * game's own `rs:` content. This file reads and checks the manifests and settles which mods load, in what order, or
 * why the server refuses to start.
 */

/** `<kind>:<name>`, as `skill:firemaking` or `map:m44_83`: what a mod claims, so that no other mod may claim it too. */
const TAG_PATTERN = /^[a-z0-9_-]+:[a-z0-9_./-]+$/;

export const ModManifestSchema = z
    .object({
        namespace: z.string().refine(isModNamespace, {
            message: 'a namespace is lower case letters and digits, with _ or - inside, and not one the game keeps',
        }),
        description: z.string().min(1),
        version: z.string().refine(isVersion, { message: 'a version, as 1.0.0' }),
        author: z.string().optional(),
        depends_on: z
            .record(z.string(), z.string().refine(isVersionRange, { message: 'a version range: 1.2.3, ^1.2.3, ~1.2.3, >=1.2.3 or *' }))
            .default({}),
        collides: z.array(z.string().regex(TAG_PATTERN, 'a tag is <kind>:<name>, as skill:firemaking')).default([]),
        overrides: z.array(z.string().regex(TAG_PATTERN, 'a tag is <kind>:<name>, as map:m45_58')).default([]),
        includes: z.object({ configs: z.boolean(), hooks: z.boolean(), cache: z.boolean() }).strict(),
        /**
         * What the server must offer for the mod to load (docs/MODS.md#the-manifest): `sequence_format: "newer"` for a mod whose
         * sequences only the newer format holds (frame sounds, more than 255 frames). A server without it leaves the
         * mod out, saying why, or refuses to start when its config names the mod. Later needs join this map.
         */
        requires: z
            .object({ sequence_format: z.enum(['435', 'newer']).optional() })
            .strict()
            .default({}),
    })
    .strict();

/** What a server offers, against which a mod's `requires` is met or not. */
export interface ServerOffers {
    sequenceFormat: '435' | 'newer';
}

/** Why a server cannot load the mod, or null when it can. */
export const unmetRequirement = (manifest: ModManifest, offers: ServerOffers): string | null =>
    manifest.requires.sequence_format === 'newer' && offers.sequenceFormat !== 'newer'
        ? "it needs sequences in the newer format (sequenceFormat 'newer', with the client release that reads them)"
        : null;

export type ModManifest = z.infer<typeof ModManifestSchema>;

export interface Mod {
    namespace: string;
    /** The mod's folder: its manifest and its configs. */
    dir: string;
    manifest: ModManifest;
}

/** The folder each `includes` flag speaks for. */
const INCLUDED_FOLDERS: Record<keyof ModManifest['includes'], string> = { configs: 'config', hooks: 'hooks', cache: 'cache' };

/** Why the mods cannot load, every reason at once. */
export class ModError extends Error {
    public constructor(public readonly reasons: string[]) {
        super(`The mods cannot load:\n- ${reasons.join('\n- ')}`);
    }
}

const isDirectory = (path: string): boolean => existsSync(path) && statSync(path).isDirectory();

/**
 * Reads and checks one mod's manifest, adding what is wrong with it to `reasons`. `folder` is the namespace the mod
 * is enabled under: its folder's name for a local mod, its key in the server config for a remote one.
 */
const readMod = (dir: string, folder: string, reasons: string[], remote: boolean): Mod | null => {
    const path = join(dir, 'mod.json');
    if (!existsSync(path)) {
        reasons.push(`${folder}: no mod.json`);
        return null;
    }
    let raw: unknown;
    try {
        raw = JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
        reasons.push(`${folder}/mod.json is not JSON: ${(error as Error).message}`);
        return null;
    }
    const parsed = ModManifestSchema.safeParse(raw);
    if (!parsed.success) {
        for (const issue of parsed.error.issues) {
            reasons.push(`${folder}/mod.json ${issue.path.join('.') || '(root)'}: ${issue.message}`);
        }
        return null;
    }
    const manifest = parsed.data;
    if (manifest.namespace !== folder) {
        reasons.push(
            remote
                ? `${folder}, fetched to ${dir}: its mod.json names namespace ${manifest.namespace}; a git mod's key in the server config is its namespace`
                : `${folder}/mod.json names namespace ${manifest.namespace}; a mod's folder is its namespace`,
        );
        return null;
    }
    for (const [flag, folderName] of Object.entries(INCLUDED_FOLDERS) as [keyof ModManifest['includes'], string][]) {
        const present = isDirectory(join(dir, folderName));
        if (manifest.includes[flag] !== present) {
            reasons.push(
                `${folder}: mod.json says includes.${flag} is ${manifest.includes[flag]}, but its ${folderName}/ folder ${present ? 'is there' : 'is not'}`,
            );
        }
    }
    // A mod's sequences go only into group 64, which a server serves only with the newer sequence format
    const sequences = join(dir, 'cache', 'sequences');
    if (
        isDirectory(sequences) &&
        readdirSync(sequences).some(name => name.endsWith('.dat')) &&
        manifest.requires.sequence_format !== 'newer'
    ) {
        reasons.push(
            `${folder} brings sequences (cache/sequences), which only a server with the newer sequence format serves: ` +
                'add "requires": { "sequence_format": "newer" } to its mod.json',
        );
        return null;
    }
    return { namespace: manifest.namespace, dir, manifest };
};

/**
 * The mods that load, in load order: every folder under `modsDir` with a mod.json, or only those `enabled` names,
 * with each of `remote`'s namespaces loaded from its folder there (a fetched checkout: docs/MODS.md#remote-mods) as though it
 * were under `modsDir`.
 * A mod loads after every mod it depends on (ties by namespace, so the order is the same on every machine).
 * @throws ModError naming every reason the mods cannot load: a bad manifest, a missing or disabled dependency, a
 * version outside the range asked for, a cycle, two mods claiming the same tag.
 */
export const loadMods = (
    modsDir: string,
    enabled?: string[],
    offers: ServerOffers = { sequenceFormat: '435' },
    /** Told of each mod left out for a requirement the server does not meet. */
    leftOut: (namespace: string, why: string) => void = () => undefined,
    /** Remote mods' folders, by namespace (docs/MODS.md#remote-mods). */
    remote: Record<string, string> = {},
): Mod[] => {
    const reasons: string[] = [];
    const folders = [
        ...new Set([
            ...(isDirectory(modsDir) ? readdirSync(modsDir).filter(name => isDirectory(join(modsDir, name))) : []),
            ...Object.keys(remote),
        ]),
    ].sort();
    const dirOf = (folder: string): string => remote[folder] ?? join(modsDir, folder);
    for (const name of enabled ?? []) {
        if (!folders.includes(name)) {
            reasons.push(`${name} is enabled in the server config, but there is no ${join(modsDir, name)}`);
        }
    }
    const chosen = enabled ? folders.filter(folder => enabled.includes(folder)) : folders;
    // A mod whose requirements this server does not meet is left out, unless the config names it: then it refuses
    const unmetOut = new Set<string>();
    const mods = chosen
        .map(folder => readMod(dirOf(folder), folder, reasons, folder in remote))
        .filter((mod): mod is Mod => mod !== null)
        .filter(mod => {
            const unmet = unmetRequirement(mod.manifest, offers);
            if (!unmet) {
                return true;
            }
            if (enabled?.includes(mod.namespace)) {
                reasons.push(`${mod.namespace} is enabled in the server config, but ${unmet}`);
            } else {
                unmetOut.add(mod.namespace);
                leftOut(mod.namespace, unmet);
            }
            return false;
        });
    const byNamespace = new Map(mods.map(mod => [mod.namespace, mod]));

    for (const mod of mods) {
        for (const [dependency, range] of Object.entries(mod.manifest.depends_on)) {
            const found = byNamespace.get(dependency);
            if (!found) {
                const there = folders.includes(dependency);
                const why = unmetOut.has(dependency)
                    ? 'left out: this server does not meet what it requires'
                    : there
                      ? 'not enabled'
                      : 'not installed';
                reasons.push(`${mod.namespace} depends on ${dependency}, which is ${why}`);
            } else if (!satisfies(found.manifest.version, range)) {
                reasons.push(`${mod.namespace} depends on ${dependency} ${range}, but ${dependency} is ${found.manifest.version}`);
            }
        }
    }

    // A tag two enabled mods claim, by collides or by overrides, is a collision: name both and the tag.
    const claimed = new Map<string, string>();
    for (const mod of mods) {
        for (const tag of new Set([...mod.manifest.collides, ...mod.manifest.overrides])) {
            const other = claimed.get(tag);
            if (other) {
                reasons.push(`${other} and ${mod.namespace} both claim ${tag}; only one of them can be enabled`);
            } else {
                claimed.set(tag, mod.namespace);
            }
        }
    }

    const ordered = orderByDependencies(mods, reasons);
    if (reasons.length) {
        throw new ModError(reasons);
    }
    return ordered;
};

/** Depth-first: dependencies before dependants, namespaces in order among equals; a cycle is named in `reasons`. */
const orderByDependencies = (mods: Mod[], reasons: string[]): Mod[] => {
    const byNamespace = new Map(mods.map(mod => [mod.namespace, mod]));
    const ordered: Mod[] = [];
    const state = new Map<string, 'visiting' | 'done'>();
    const visit = (mod: Mod, path: string[]): void => {
        if (state.get(mod.namespace) === 'done') {
            return;
        }
        if (state.get(mod.namespace) === 'visiting') {
            const cycle = [...path.slice(path.indexOf(mod.namespace)), mod.namespace];
            reasons.push(`the mods depend on each other in a circle: ${cycle.join(' -> ')}`);
            return;
        }
        state.set(mod.namespace, 'visiting');
        for (const dependency of Object.keys(mod.manifest.depends_on).sort()) {
            const found = byNamespace.get(dependency);
            if (found) {
                visit(found, [...path, mod.namespace]);
            }
        }
        state.set(mod.namespace, 'done');
        ordered.push(mod);
    };
    for (const mod of [...mods].sort((a, b) => a.namespace.localeCompare(b.namespace))) {
        visit(mod, []);
    }
    return ordered;
};

/** The namespaces a mod's content may name: the game's, its own and those of the mods it depends on. */
export const visibleNamespaces = (mod: Mod): Set<string> => new Set(['rs', mod.namespace, ...Object.keys(mod.manifest.depends_on)]);
