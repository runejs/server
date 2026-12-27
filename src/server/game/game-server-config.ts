import type { ModsConfig } from '@engine/mods/sources';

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
    /**
     * Where a brand-new character starts: on Tutorial Island, with nothing (`tutorial`), or as
     * `data/config/new-player.json` says (`demo`, the dynamic quests' demo at Seers' Village: a temporary override).
     * Unset: `tutorial`. Characters that exist already are never moved by it.
     */
    newPlayerStart?: 'tutorial' | 'demo';
    /**
     * Whether random events come by themselves (src/plugins/random-events). Unset: they do. An operator can bring one with
     * `::randomevent` either way.
     */
    randomEvents?: boolean;
    /**
     * Monsters, rocks, trees, stalls and what else comes back sooner the more players are on (src/engine/world/skill-util/respawn.ts) do
     * so as if at least this many were. At 2000 and beyond everything is back in half an empty world's time: for monsters that is what
     * OSRS always has, for its rocks and trees twice as quick. Unset, or 0: by those who are on alone, as in 2006.
     */
    respawnsAsWith?: number;
    /**
     * How many hands one builder of Mort'ton's temple counts for (src/plugins/quests/shades-of-mortton/temple). Unset, or 1: for one, as in
     * 2006, when it took a team. A small server sets more, for a player who has nobody to build with.
     */
    templeBuilderHands?: number;
    adminDropsEnabled: boolean;
    bypassTeleportRequirements?: boolean;
    playerSavePath?: string;
    /** The source cache: every index the config does not describe. Read, never written. */
    cacheDir?: string;
    /** Where the cache built from config is written and served from. Defaults to `.cache/build`. */
    builtCacheDir?: string;
    /** Where mods are (docs/MODS.md): one folder per mod, named by its namespace. Defaults to `mods`. */
    modsDir?: string;
    /** Where mods' hooks are compiled to (`npm run build` puts them in `dist/mods`). */
    modsBuildDir?: string;
    /**
     * The mods that load (docs/MODS.md#remote-mods). Unset: every mod in `modsDir` and every git mod the lock
     * (`modsLockPath`) pins. A list of namespaces: those, each a folder in `modsDir` or a mod the lock pins. A map from
     * namespace to `"local"` (its folder in `modsDir`) or a git dependency pinned to a commit, `{ "git": "<url>", "ref":
     * "<branch or tag>", "commit": "<full 40-character sha>" }`, read instead of the lock. Git mods are fetched at build
     * time by `npm run mods:fetch` and loaded from `modsCacheDir`. Disabling a mod is leaving it out.
     */
    mods?: ModsConfig;
    /** Where git mods are fetched to, one folder per namespace and commit. Defaults to `.cache/mods`. */
    modsCacheDir?: string;
    /**
     * The committed lock of git mods (docs/MODS.md#remote-mods): loaded when `mods` is unset, and picked by name from a
     * list. Defaults to `mods.lock.json`; an empty path reads none.
     */
    modsLockPath?: string;
    /**
     * The sequences the cache build serves. Config group 12 is always the 435 cache's, byte for byte. '435' (the
     * default) serves only that, and loads no mod that brings sequences; 'newer' also serves group 64, every sequence
     * in the format OSRS's take (frame sounds and all), the 435's re-encoded and the mods' added, and turns away a
     * client whose release cannot read it (docs/MODS.md#sequences-and-the-client).
     */
    sequenceFormat?: '435' | 'newer';
    /**
     * The game's soundbank (an SF2 made from OSRS's instrument patches), served to clients as cache archive 13 for their
     * own synthesizer. Jagex's file: kept outside git, a path on each server. Unset, or no file there: no archive 13,
     * and clients play music through the system's MIDI device, as the 435 client did.
     */
    soundbankPath?: string;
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
     * At 5 or more the cache build may make a data file up to 256 MiB, which release 5 and later take; below, it
     * keeps to the 50 MiB every older client takes (build-cache dataFileLimit).
     */
    minimumClientVersion?: number;
    /**
     * The oldest client release the server takes, as YYMMDDNN (26121801: 2026-12-18, patch 1), checked by the login
     * server before any game session: a client whose release id is lower, or that sends none (every client from
     * before release ids), gets the login reply "RuneScape has been updated" (docs/CLIENT-RELEASES.md). Unset: no
     * check. Set, the cache build may also make a data file up to 256 MiB, as every client with a release id takes.
     */
    minimumClientRelease?: number;
    /**
     * The fewest players a lander of Pest Control sails with. Unset: 5, as in 2006. A small server may set less; the creatures are as many
     * as the players make them.
     */
    pestControlMinimumPlayers?: number;
    /**
     * The most leaks Murphy's trawler has at once in the Fishing Trawler. Unset: 9. One player alone has four at most in any case, and each more adds
     * three; less makes a trip easier for a small server.
     */
    fishingTrawlerMostLeaks?: number;
    /** Where players get the current client, named in the update message. */
    clientDownload?: string;
}

/** Whether a character made now starts on Tutorial Island. */
export const startsOnTutorialIsland = ({ newPlayerStart = 'tutorial' }: Pick<GameServerConfig, 'newPlayerStart'>): boolean =>
    newPlayerStart === 'tutorial';
