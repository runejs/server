import { dataPath } from '@engine/config/data-dir';
import { ItemRegistry, registryOptionsFromEnv } from '@engine/config/item-registry';

/**
 * Item keys to ids, from the registry. Kept apart from the config handler so that a plugin's constants can name
 * items at module scope and a unit test that mocks the config handler still resolves them: before the configs
 * load, the registry file is read directly, and an unregistered key is an error, since the server assigns ids on
 * boot and the registry is committed with the item.
 */
let loaded: ItemRegistry | null = null;
let fallback: ItemRegistry | null = null;

/**
 * Called by the config handler once the registry is loaded, so lookups use the live instance.
 */
export const useItemRegistry = (registry: ItemRegistry): void => {
    loaded = registry;
};

export const gameId = (key: string): number => {
    const registry =
        loaded ??
        (fallback ??= ItemRegistry.load(dataPath('config', 'item-registry.json'), { ...registryOptionsFromEnv(), readonly: true }));
    const id = registry.idOf(key);
    if (id === undefined) {
        throw new Error(`Item ${key} has no id in the registry. Is it configured, and has the server booted since it was added?`);
    }
    return id;
};
