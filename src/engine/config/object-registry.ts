import { KeyRegistry, type RegistryData, type RegistryOptions, type RegistryRules, readRegistryData } from '@engine/config/key-registry';

/** The 435 cache's objects: 0 - 19121, named by number (docs/MODS.md#numbering); the registry holds no keys for them. */
export const NATIVE_OBJECT_COUNT = 19122;

/** Ids below this are static objects (the 435's, and mods' after them); from it up, objects a running server adds. */
export const STATIC_OBJECT_ID_LIMIT = 40000;

/** The object registry's file (data/config/object-registry.json): see key-registry.ts. */
export type ObjectRegistryData = RegistryData<'objects'>;

const OBJECT_RULES: RegistryRules<'objects'> = {
    kind: 'Object',
    group: 'objects',
    counterEnd: STATIC_OBJECT_ID_LIMIT,
    counterEndFor: 'objects a running server adds',
    seedEnd: STATIC_OBJECT_ID_LIMIT,
    seededBy: `Write one with next_id ${NATIVE_OBJECT_COUNT} and no ids: the 435 objects are named by number.`,
};

export const objectRegistryOptionsFromEnv = (): RegistryOptions => ({
    readonly: process.env.RUNEJS_REGISTRY_READONLY === '1' || Boolean(process.env.CI),
});

/** The object registry: a key registry with the object ranges, holding only keys beyond the 435's objects. */
export class ObjectRegistry extends KeyRegistry<'objects'> {
    public constructor(
        data: ObjectRegistryData = { next_id: NATIVE_OBJECT_COUNT, versions: { objects: 0 }, hash: {}, ids: {} },
        options: RegistryOptions = {},
    ) {
        super(OBJECT_RULES, data, options);
    }

    public static load(path: string, options: RegistryOptions = {}): ObjectRegistry {
        return new ObjectRegistry(readRegistryData(path, OBJECT_RULES), options);
    }
}
