/**
 * The archives whose contents the server builds from config when nothing else is said: index 2, the config archive,
 * holds the item group. The build says which it wrote (songs add 6, jingles 11). A client whose copy of one of these
 * differs from the server's shows items the server no longer has, or cannot fetch a song the server plays.
 */
export const BUILT_ARCHIVES = [2];

/**
 * Whether a client holds an older copy of an archive the server builds. The client reads its archives' reference
 * tables once, when it starts, and never again (a relog does not refresh it), so the only cure is a restart, which downloads the
 * new one. A client that sent no CRCs, or a server that has not built yet, is never called stale.
 */
export const cacheStale = (built: number[], client: number[] | undefined, archives: number[] = BUILT_ARCHIVES): boolean =>
    built.length > 0 &&
    client !== undefined &&
    archives.some(archive => built[archive] !== undefined && client[archive] !== built[archive]);

/** What a player whose client holds an older cache is told, in chatbox lines. */
export const staleCacheLines = (): string[] => [
    "The game's data has been updated since your client started.",
    'Close the client and start it again to download it; logging in again is not enough.',
    'You will be logged out in a few seconds.',
];
