import { existsSync, statSync } from 'fs';
import { loadConfigurationFiles } from '@runejs/common/fs';
import type { ObjectDefinition } from '@engine/cache/object-codec';
import { type RefResolver, nativeRefsOnly, refKeys } from '@engine/config/cache-refs';
import { type ObjectCacheBlock, objectDefinitionFromBlock } from '@engine/config/object-cache-config';
import { NATIVE_OBJECT_COUNT, type ObjectRegistry } from '@engine/config/object-registry';
import { type ModSource, definedKeyProblem, namedKeyProblem } from '@engine/mods/content';
import { ModError } from '@engine/mods/manifest';

/**
 * Objects content defines (docs/MODS.md#config): an entry with a `cache` block is an object of its own, with an id from
 * the object registry. The 435's objects are not here: they stay named by number, their definitions read from the
 * source cache.
 */
export interface ObjectServerConfig {
    cache: ObjectCacheBlock;
}

export interface LoadedObjects {
    /** Every configured object's definition, by id. */
    definitions: Map<number, ObjectDefinition>;
    /** Every configured object's id, by key. */
    ids: Record<string, number>;
}

const isDirectory = (path: string): boolean => existsSync(path) && statSync(path).isDirectory();

/**
 * Reads the object configs under `path` (when there is such a folder) and then each mod's, in load order. A mod's
 * objects are keyed in its namespace, and a transform names only what the mod may see; a 435 object is named by
 * number (`rs:object/<id>`).
 */
export async function loadObjectConfigurations(
    path: string,
    registry: ObjectRegistry,
    mods: ModSource[] = [],
    ref: RefResolver = nativeRefsOnly,
    /** A mod's object's source number, kept where free (docs/MODS.md#numbering). */
    sourceNumber: (key: string) => number | undefined = () => undefined,
): Promise<LoadedObjects> {
    const problems: string[] = [];
    const entries: { key: string; config: ObjectServerConfig; mod?: ModSource }[] = [];
    const sources: { dir: string; mod?: ModSource }[] = [
        ...(isDirectory(path) ? [{ dir: path }] : []),
        ...mods.map(mod => ({ dir: mod.dir, mod })),
    ];
    for (const { dir, mod } of sources) {
        for (const configs of await loadConfigurationFiles<Record<string, ObjectServerConfig>>(dir)) {
            for (const [key, config] of Object.entries(configs)) {
                const problem =
                    (mod ? definedKeyProblem(mod, key, 'its objects') : null) ??
                    (entries.some(entry => entry.key === key) ? `${key} is defined twice` : null) ??
                    (config.cache ? null : `${key} has no cache block: an object content defines is one of its own`);
                problem ? problems.push(problem) : entries.push({ key, config, mod });
            }
        }
    }

    registry.assignAllKeeping(
        entries.map(({ key }) => ({ key, proposed: sourceNumber(key) })),
        NATIVE_OBJECT_COUNT,
    );
    const definitions = new Map<number, ObjectDefinition>();
    const ids: Record<string, number> = {};
    for (const { key, config, mod } of entries) {
        const id = registry.idOf(key)!;
        ids[key] = id;
        for (const child of config.cache.transforms?.children ?? []) {
            const named = child && mod ? namedKeyProblem(mod, child, `${key}'s transforms`) : null;
            if (named) {
                problems.push(named);
            }
        }
        const { models, typed_models, animation, transforms } = config.cache;
        const refs = [
            ...(models ?? []),
            ...(typed_models ?? []).map(([model]) => model),
            animation,
            transforms?.varbit ?? undefined,
            transforms?.varp ?? undefined,
        ];
        for (const named of mod ? refKeys(refs) : []) {
            const problem = namedKeyProblem(mod!, named, `${key}'s models, animation and transforms`);
            if (problem) {
                problems.push(problem);
            }
        }
        try {
            definitions.set(
                id,
                objectDefinitionFromBlock(
                    id,
                    config.cache,
                    child => (entries.some(entry => entry.key === child) ? registry.idOf(child) : undefined),
                    ref,
                ),
            );
        } catch (error) {
            problems.push((error as Error).message);
        }
    }
    if (problems.length) {
        throw new ModError(problems);
    }
    return { definitions, ids };
}
