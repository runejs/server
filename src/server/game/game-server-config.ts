export interface GameServerConfig {
    rsaMod: string;
    rsaExp: string;
    host: string;
    port: number;
    encryptionEnabled: boolean;
    loginServerHost: string;
    loginServerPort: number;
    updateServerHost: string;
    updateServerPort: number;
    showWelcome: boolean;
    expRate: number;
    giveAchievements: boolean;
    checkCredentials: boolean;
    tutorialEnabled: boolean;
    adminDropsEnabled: boolean;
    bypassTeleportRequirements?: boolean;
    playerSavePath?: string;
    /** The source cache: every index the config does not describe. Read, never written. */
    cacheDir?: string;
    /** Where the cache built from config is written and served from. Defaults to `.cache/build`. */
    builtCacheDir?: string;
    /** The server's data directory. Defaults to `data`. */
    dataDir?: string;
    /**
     * Port for the privileged admin channel. Unset means the channel is never opened.
     */
    adminPort?: number;
    /**
     * Interface the admin channel binds. Defaults to loopback; a container publishes it to the host's loopback.
     */
    adminHost?: string;
    /**
     * Who may create an account by logging in with a new name: anyone ('open', the default) or only the names in
     * `invitedPlayers` ('invited'). Existing accounts always log in. A server reachable from the internet should be
     * 'invited': a new player can start a game-master seat.
     */
    newAccounts?: 'open' | 'invited';
    invitedPlayers?: string[];
    /**
     * The oldest release client the server takes (the version a release jar is built with). A player whose client
     * is older, or a development client that sends no version, is told to update and logged out. Unset: no check.
     */
    minimumClientVersion?: number;
    /** Where players get the current client, named in the update message. */
    clientDownload?: string;
}
