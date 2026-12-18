import type { ByteBuffer } from '@runejs/common';

/**
 * A release client's id at login (docs/CLIENT-RELEASES.md): after the password's terminating 0 in the login block's
 * RSA part, the marker byte, then the release id as a big-endian int, YYMMDDNN (26121801: 2026-12-18, patch 1).
 */
export const RELEASE_MARKER = 0x52;

/** What the release check reads from the server config. */
export interface ReleaseCheck {
    /** The oldest client release (YYMMDDNN) the server takes at login. Unset: any client, marked or not. */
    minimumClientRelease?: number;
}

/**
 * The release id after the password, where the buffer stands: 0 when there is no marker (a development client, the
 * clients from before release ids, any other 435 client) or anything else follows.
 */
export const readReleaseId = (block: ByteBuffer): number => {
    if (block.readable < 5 || block.get('byte', 'u') !== RELEASE_MARKER) {
        return 0;
    }
    return block.get('int');
};

/** Why a client of this release is turned away at login, or null when it is let through. */
export const releaseRefused = (config: ReleaseCheck, releaseId: number): string | null => {
    const minimum = config.minimumClientRelease;
    if (!minimum || releaseId >= minimum) {
        return null;
    }
    return releaseId
        ? `its client is release ${releaseId}, and this server needs ${minimum} or later`
        : `its client sends no release id, and this server needs release ${minimum} or later`;
};
