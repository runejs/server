import type { Player } from './player';

/**
 * What a client can take beyond the 435 protocol, as it says after logging in: the release report (opcode 200)
 * carries the release version in its low 16 bits (0 from a development build) and these bits in its high 16. A client
 * that never reported, or lacks a bit, is sent none of that feature's packets: an unknown packet logs it out.
 */
export const CLIENT_FEATURE_DEFINITIONS = 1;
/**
 * Bit 2: the client reads sequences in the newer format (opcode 1's frame count a short, opcode 13's frame sounds),
 * as a server with sequenceFormat 'newer' serves every sequence in group 64, and needs (docs/MODS.md#sequences-and-the-client).
 */
export const CLIENT_FEATURE_SEQUENCES = 2;

export const releaseOf = (report: number): number => report & 0xffff;
export const featuresOf = (report: number): number => report >>> 16;

export const hasClientFeature = (player: Player, feature: number): boolean => ((player.metadata.clientFeatures ?? 0) & feature) !== 0;

const reportListeners: ((player: Player) => void)[] = [];

/** Called once per login, when the client has said what it is. */
export const onClientReport = (listener: (player: Player) => void): void => {
    reportListeners.push(listener);
};

export const clientReported = (player: Player, report: number): void => {
    const release = releaseOf(report);
    if (release > 0) {
        player.metadata.clientRelease = release;
    }
    player.metadata.clientFeatures = featuresOf(report);
    for (const listener of reportListeners) {
        listener(player);
    }
};
