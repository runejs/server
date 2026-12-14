/**
 * Whether a client may play on a server that needs at least `minimum`: a release client reports its version after
 * logging in; a development client reports none. With no minimum set, every client may.
 */
export const clientOutdated = (minimum: number | undefined, reported: number | undefined): boolean =>
    minimum !== undefined && (reported ?? 0) < minimum;

/** What an outdated client's player is told, in chatbox lines. */
export const updateLines = (minimum: number, reported: number | undefined, download?: string): string[] => [
    reported === undefined
        ? `This server needs the RuneJS release client, version ${minimum} or newer.`
        : `Your client is out of date: version ${reported}, and this server needs version ${minimum}.`,
    download ? `Get the new client: ${download}` : 'Ask whoever sent you the client for the new one.',
    'You will be logged out in a few seconds.',
];
