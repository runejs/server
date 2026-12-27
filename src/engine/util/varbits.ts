import { filestore } from '@server/game/game-server';

const varbitMasks: number[] = [];

/** Whether there is anybody or anything to be seen for this value: a form's id, and none (-1, or 65535 as the cache writes it) where nothing is. */
export const isForm = (id: number | null | undefined): id is number => id !== null && id !== undefined && id >= 0 && id !== 65535;

/**
 * Returns the index to morph actor/object into, based on set config
 * @param varbitId
 * @param playerConfig
 * @return index to morph into
 */
export function getVarbitMorphIndex(varbitId, playerConfig) {
    if (varbitMasks.length === 0) {
        let i = 2;
        for (let i_7_ = 0; i_7_ < 32; i_7_++) {
            varbitMasks[i_7_] = -1 + i;
            i += i;
        }
    }
    const varbitDefinition = filestore.configStore.varbitStore.getVarbit(varbitId);

    if (!varbitDefinition) {
        throw new Error(`Could not find varbit definition for id ${varbitId}`);
    }

    const mostSignificantBit = varbitDefinition.mostSignificantBit;
    const configId = varbitDefinition.index;
    const leastSignificantBit = varbitDefinition.leastSignificantBit;
    // TODO: Unknown
    const i_8_ = varbitMasks[mostSignificantBit - leastSignificantBit];
    const configValue = playerConfig && playerConfig[configId] ? playerConfig[configId] : 0;
    return (configValue >> leastSignificantBit) & i_8_;
}

/**
 * Sets one varbit's value for a player: the bits it owns within its client config are replaced, the rest of that
 * config is kept, and the config is sent. This is how a morphing object (a canoe station, a door) is shown in a
 * different stage to one player.
 */
export function setVarbit(
    player: { metadata: { configs?: number[] }; outgoingPackets: { updateClientConfig(configId: number, value: number): void } },
    varbitId: number,
    value: number,
): void {
    const varbitDefinition = filestore.configStore.varbitStore.getVarbit(varbitId);
    if (!varbitDefinition) {
        throw new Error(`Could not find varbit definition for id ${varbitId}`);
    }

    const { index: configId, leastSignificantBit, mostSignificantBit } = varbitDefinition;
    const width = mostSignificantBit - leastSignificantBit + 1;
    const mask = ((1 << width) - 1) << leastSignificantBit;
    const current = player.metadata.configs?.[configId] ?? 0;
    const next = (current & ~mask) | ((value << leastSignificantBit) & mask);
    player.outgoingPackets.updateClientConfig(configId, next);
}
