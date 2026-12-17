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

/**
 * Ids below this are the static items in data/config/items, assigned here and committed. Ids from it up belong to
 * items a running server adds (quest items, from their own ledger), so a static item added later can never take an
 * id a live server has already handed out.
 */
/** The 435 cache's items, 0 to 9931, every one keyed in the registry. */
export const NATIVE_ITEM_COUNT = 9932;

export const STATIC_ITEM_ID_LIMIT = 30000;

/**
 * Static items born on a running server (`item_add`, item-additions.json): their ids, and the same ids once someone
 * folds them into the files. The registry's own counter stops below this, so an item a developer adds in git and one
 * added live can never take the same id, whichever reaches git first.
 */
export const LIVE_STATIC_ITEM_IDS = { first: 20000, end: STATIC_ITEM_ID_LIMIT };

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
    counterEnd: LIVE_STATIC_ITEM_IDS.first,
    counterEndFor: 'items added on a running server',
    seedEnd: STATIC_ITEM_ID_LIMIT,
    seededBy: "Run 'npm run items -- import-cache' to seed it from the cache.",
};

/** The item registry: a key registry with the item ranges (see key-registry.ts for what a registry is). */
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
