import { KeyRegistry, type RegistryData, type RegistryOptions, type RegistryRules, readRegistryData } from '@engine/config/key-registry';

/**
 * Ids below this are the static NPCs in data/config/npcs (the 435 cache's 0 - 5045, and mods' after them). From it
 * up to 8191, the most NPC sync's 13 bits can carry, belong to NPCs a running server adds.
 */
/** The 435 cache's NPCs, 0 to 5045, every one keyed in the registry. */
export const NATIVE_NPC_COUNT = 5046;

export const STATIC_NPC_ID_LIMIT = 7000;

/** The NPC registry's file (data/config/npc-registry.json): see key-registry.ts. */
export type NpcRegistryData = RegistryData<'npcs'>;

const NPC_RULES: RegistryRules<'npcs'> = {
    kind: 'NPC',
    group: 'npcs',
    counterEnd: STATIC_NPC_ID_LIMIT,
    counterEndFor: 'NPCs a running server adds',
    seedEnd: STATIC_NPC_ID_LIMIT,
    seededBy: "Run 'npm run npcs -- import-cache' to seed it from the cache.",
};

/**
 * The registry options the environment asks for: read-only in CI and on the deployed server
 * (RUNEJS_REGISTRY_READONLY=1), shuffled for the NPC id shuffle test (RUNEJS_NPC_ID_SHUFFLE=<seed>).
 */
export const npcRegistryOptionsFromEnv = (): RegistryOptions => ({
    readonly: process.env.RUNEJS_REGISTRY_READONLY === '1' || Boolean(process.env.CI),
    shuffleSeed: process.env.RUNEJS_NPC_ID_SHUFFLE ? Number(process.env.RUNEJS_NPC_ID_SHUFFLE) : undefined,
});

/** The NPC registry: a key registry with the NPC ranges. */
export class NpcRegistry extends KeyRegistry<'npcs'> {
    public constructor(data: NpcRegistryData = { next_id: 0, versions: { npcs: 0 }, hash: {}, ids: {} }, options: RegistryOptions = {}) {
        super(NPC_RULES, data, options);
    }

    public static load(path: string, options: RegistryOptions = {}): NpcRegistry {
        return new NpcRegistry(readRegistryData(path, NPC_RULES), options);
    }
}
