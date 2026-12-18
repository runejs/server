import { CLIENT_FEATURE_SEQUENCES } from '@engine/world/actor/player/client-features';

/**
 * Whether a client may play on a server that needs at least `minimum`: a release client reports its version after
 * logging in; a development client reports none. With no minimum set, every client may.
 */
export const clientOutdated = (minimum: number | undefined, reported: number | undefined): boolean =>
    minimum !== undefined && (reported ?? 0) < minimum;

/**
 * The client features a server needs to be played at all: with group 64 served, every sequence in the newer format
 * (docs/MODS.md#sequences-and-the-client), a client that reads only the 435's would draw every animated thing wrong.
 */
export const requiredClientFeatures = (config: { sequenceFormat?: '435' | 'newer' }): number =>
    config.sequenceFormat === 'newer' ? CLIENT_FEATURE_SEQUENCES : 0;

/** The required features a client's report lacks. */
export const missingClientFeatures = (required: number, reported: number | undefined): number => required & ~(reported ?? 0);

/** What an outdated client's player is told, in chatbox lines; `missing` names features it lacks. */
export const updateLines = (minimum: number | undefined, reported: number | undefined, download?: string, missing = 0): string[] => [
    minimum !== undefined && clientOutdated(minimum, reported)
        ? reported === undefined
            ? `This server needs the RuneJS release client, version ${minimum} or newer.`
            : `Your client is out of date: version ${reported}, and this server needs version ${minimum}.`
        : (missing & CLIENT_FEATURE_SEQUENCES) !== 0
          ? "Your client cannot read this server's animations: it needs a RuneJS release client that reads the newer format."
          : 'Your client is out of date for this server.',
    download ? `Get the new client: ${download}` : 'Ask whoever sent you the client for the new one.',
    'You will be logged out in a few seconds.',
];
