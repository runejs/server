import { KeyRegistry, type RegistryData, type RegistryOptions, type RegistryRules, readRegistryData } from '@engine/config/key-registry';

/** The 435 cache's NPCs, 0 to 5045, every one keyed in the registry. */
export const NATIVE_NPC_COUNT = 5046;

/** NPC sync gives an NPC's id 13 bits: 8191 is the last. */
export const NPC_ID_END = 8192;

/** The NPC registry's file (data/config/npc-registry.json): see key-registry.ts. */
export type NpcRegistryData = RegistryData<'npcs'>;

const NPC_RULES: RegistryRules<'npcs'> = {
    kind: 'NPC',
    group: 'npcs',
    firstNew: NATIVE_NPC_COUNT,
    idEnd: NPC_ID_END,
    idEndWhy: "NPC sync gives an NPC's id 13 bits",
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
