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
    cacheDir?: string;
    /**
     * Port for the privileged admin channel. Unset means the channel is never opened.
     */
    adminPort?: number;
    /**
     * Interface the admin channel binds. Defaults to loopback; a container publishes it to the host's loopback.
     */
    adminHost?: string;
}
