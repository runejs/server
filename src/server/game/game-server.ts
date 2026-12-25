import { existsSync, readFileSync } from 'fs';
import type { Server } from 'net';
import { basename } from 'path';

import { logger } from '@runejs/common';
import { SocketServer, parseServerConfig } from '@runejs/common/net';
import { Filestore } from '@runejs/filestore';

import { buildCache, dataFileLimit, referenceTableCrcs } from '@engine/cache/build-cache';
import '@engine/cache/whole-files';
import {
    itemMap,
    songRegistry,
    itemRegistry,
    loadCoreConfigurations,
    itemAdditions,
    itemEdits,
    loadGameConfigurations,
    reloadItems,
    saveItemRegistryIfDirty,
    saveNpcRegistryIfDirty,
    npcDefinitions,
    npcRegistry,
    objectDefinitions,
    objectRegistry,
    kindRegistries,
    modCacheGroups,
    saveKindRegistriesIfDirty,
    saveObjectRegistryIfDirty,
    xteaRegions,
    activeMods,
} from '@engine/config/config-handler';
import { setDataDir } from '@engine/config/data-dir';
import type { GameServerConfig } from '@server/game/game-server-config';
import { GatewayServer } from '@server/gateway/gateway-server';

/**
 * The singleton instance containing the server's active configuration settings.
 */
export let serverConfig: GameServerConfig;

/**
 * The singleton instance referencing the game's asset file store.
 */
export let filestore: Filestore;

export const DEFAULT_BUILT_CACHE_DIR = '.cache/build';

/**
 * The reference-table CRC of every index of the cache the update server serves, as a client that holds that cache
 * sends them at login. Empty until the configuration has loaded.
 */
export let builtCacheCrcs: number[] = [];
/** The archives the build wrote into, whose copies a client must hold as the server's (see client-cache). */
export let builtArchives: number[] = [];

export const openGatewayServer = (host: string, port: number): Server => {
    return SocketServer.launch<GatewayServer>('Game Gateway Server', host, port, socket => new GatewayServer(socket));
};

/**
 * @param configDir Directory holding `server-config.json`. Defaults to `./config`.
 */
/** The soundbank the server config names, or nothing (said in the log when the path names no file). */
const readSoundbank = (path: string | undefined): Buffer | undefined => {
    if (!path) {
        return undefined;
    }
    if (!existsSync(path)) {
        logger.warn(`The soundbank at ${path} is not there; the cache gets no archive 13, and clients play music without it.`);
        return undefined;
    }
    return readFileSync(path);
};

/**
 * Reads the server config, the data and the source cache, without building a cache or saving a registry: what a
 * tool that reads the game (its NPCs, its map) needs. {@link setupConfig} does this, then builds.
 * @returns the source cache's directory, or null when there is no usable server config.
 */
export async function loadServerConfiguration(configDir?: string): Promise<string | null> {
    serverConfig = parseServerConfig<GameServerConfig>(configDir ? { configDir } : undefined);

    if (!serverConfig) {
        logger.error('Unable to start server due to missing or invalid server configuration.');
        return null;
    }

    setDataDir(serverConfig.dataDir || 'data');
    await loadCoreConfigurations();

    // The source cache is what config does not describe, read while the configs load. The item group and the rest
    // are built from the loaded config into the cache the update server serves; items are never read from a cache.
    const sourceCacheDir = serverConfig.cacheDir || 'cache';
    filestore = new Filestore(sourceCacheDir, { xteas: xteaRegions });

    await loadGameConfigurations();
    return sourceCacheDir;
}

export async function setupConfig(configDir?: string): Promise<boolean> {
    const sourceCacheDir = await loadServerConfiguration(configDir);
    if (sourceCacheDir === null) {
        return false;
    }
    const builtCacheDir = serverConfig.builtCacheDir || DEFAULT_BUILT_CACHE_DIR;
    const built = buildCache({
        sourceCacheDir,
        builtCacheDir,
        items: itemMap,
        registry: itemRegistry,
        maxDataFile: dataFileLimit(serverConfig.minimumClientVersion, serverConfig.minimumClientRelease),
        settings: `mods ${activeMods.map(mod => mod.namespace).join(', ') || '(none)'} and sequenceFormat '${serverConfig.sequenceFormat ?? '435'}'`,
        // A remote mod's folder is its commit (mods/sources.ts)
        mods: activeMods.map(mod => `${mod.namespace} ${mod.manifest.version} ${basename(mod.dir)}`),
        songs: songRegistry
            .added()
            .map(song => ({ key: song.key, archive: song.archive, id: song.id, name: song.name, midi: songRegistry.midi(song)! })),
        soundbank: readSoundbank(serverConfig.soundbankPath),
        npcs: { definitions: npcDefinitions, registry: npcRegistry },
        objects: { definitions: objectDefinitions, registry: objectRegistry },
        modCache: {
            groups: modCacheGroups,
            sequences: kindRegistries.sequences,
            sequenceFormat: serverConfig.sequenceFormat ?? '435',
            varbits: kindRegistries.varbits,
            varps: kindRegistries.varps,
            spotanims: kindRegistries.spotanims,
        },
    });
    builtArchives = built.archives;
    // From here the server reads what it serves: the built cache, a mod's map squares in it (docs/MODS.md#map-squares), and the
    // keys of the squares a mod owns gone, as they are stored unencrypted.
    filestore = new Filestore(builtCacheDir, { xteas: xteaRegions });
    builtCacheCrcs = referenceTableCrcs(builtCacheDir);
    saveItemRegistryIfDirty();
    saveNpcRegistryIfDirty();
    saveObjectRegistryIfDirty();
    saveKindRegistriesIfDirty();
    // Live edits and additions are laid over the items after the build, which encodes only committed config: clients
    // are sent them, and their cache still matches the build. (On a first start the item-edits plugin opens them.)
    if (itemEdits || itemAdditions) {
        itemEdits?.reload();
        itemAdditions?.reload();
        await reloadItems();
    }
    return true;
}
