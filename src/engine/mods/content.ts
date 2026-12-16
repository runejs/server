import { existsSync, statSync } from 'fs';
import { join } from 'path';
import { type Mod, visibleNamespaces } from '@engine/mods/manifest';

/**
 * What a mod brings to one kind of config (`items`, `npc-spawns`, `item-spawns`, `shops`): the folder under its
 * `config/`, and the namespaces its content may name. A mod defines keys only in its own namespace, and names only
 * the game's, its own and those of the mods it depends on.
 */
export interface ModSource {
    namespace: string;
    dir: string;
    visible: Set<string>;
}

/** The mods, in load order, that have a `config/<kind>` folder. */
export const modSources = (mods: Mod[], kind: string): ModSource[] =>
    mods
        .map(mod => ({ namespace: mod.namespace, dir: join(mod.dir, 'config', kind), visible: visibleNamespaces(mod) }))
        .filter(source => existsSync(source.dir) && statSync(source.dir).isDirectory());

/** The namespace of a key (`gwd` of `gwd:general_graardor`), or '' for none. */
export const namespaceOf = (key: string): string => key.slice(0, Math.max(0, key.indexOf(':')));

/** What is wrong with a key a mod defines: it must be in the mod's own namespace. */
export const definedKeyProblem = (source: ModSource, key: string, where: string): string | null =>
    namespaceOf(key) === source.namespace
        ? null
        : `${source.namespace} defines ${key} in ${where}; a mod defines keys in its own namespace (${source.namespace}:…)`;

/** What is wrong with a key a mod's content names: its namespace must be the game's, the mod's or a dependency's. */
export const namedKeyProblem = (source: ModSource, key: unknown, where: string): string | null => {
    if (typeof key !== 'string' || !key.includes(':')) {
        return `${source.namespace} names ${JSON.stringify(key)} in ${where}, which is not a key`;
    }
    const namespace = namespaceOf(key);
    return source.visible.has(namespace)
        ? null
        : `${source.namespace} names ${key} in ${where}, but does not depend on ${namespace} (add it to depends_on)`;
};
