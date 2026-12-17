import {
    KeyRegistry,
    type RegistryData,
    type RegistryOptions,
    type RegistryRules,
    readRegistryData,
    shuffleIds,
} from '@engine/config/key-registry';

/** The item registry's file (data/config/item-registry.json): see key-registry.ts. */
export type ItemRegistryData = RegistryData<'items'>;

/** The 435 cache's items, 0 to 9931, every one keyed in the registry. */
export const NATIVE_ITEM_COUNT = 9932;

/** Item ids are 16 bits on the wire, and 65535 means none. */
export const ITEM_ID_END = 65535;

/** Read-only, or shuffled for the id shuffle test (RUNEJS_ITEM_ID_SHUFFLE): see key-registry.ts. */
export type ItemRegistryOptions = RegistryOptions;

/**
 * The registry options the environment asks for: read-only in CI and on the deployed server
 * (RUNEJS_REGISTRY_READONLY=1), shuffled for the id shuffle test (RUNEJS_ITEM_ID_SHUFFLE=<seed>).
 */
export const registryOptionsFromEnv = (): ItemRegistryOptions => ({
    readonly: process.env.RUNEJS_REGISTRY_READONLY === '1' || Boolean(process.env.CI),
    shuffleSeed: process.env.RUNEJS_ITEM_ID_SHUFFLE ? Number(process.env.RUNEJS_ITEM_ID_SHUFFLE) : undefined,
});

export { shuffleIds };

const ITEM_RULES: RegistryRules<'items'> = {
    kind: 'Item',
    group: 'items',
    firstNew: NATIVE_ITEM_COUNT,
    idEnd: ITEM_ID_END,
    idEndWhy: 'item ids are 16 bits, and 65535 means none',
    seededBy: "Run 'npm run items -- import-cache' to seed it from the cache.",
};

/** The item registry (see key-registry.ts for what a registry is). */
export class ItemRegistry extends KeyRegistry<'items'> {
    public constructor(
        data: ItemRegistryData = { next_id: 0, versions: { items: 0 }, hash: {}, ids: {} },
        options: ItemRegistryOptions = {},
    ) {
        super(ITEM_RULES, data, options);
    }

    /**
     * Reads the registry file. A missing file is an error: the registry is seeded by `items import-cache`, and a
     * server without one would hand out ids from zero.
     */
    public static load(path: string, options: ItemRegistryOptions = {}): ItemRegistry {
        return new ItemRegistry(readRegistryData(path, ITEM_RULES), options);
    }
}
