import { createHash } from 'crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';
import { join } from 'path';
import type { ItemDetails } from '@engine/config/item-config';
import { NATIVE_ITEM_COUNT, type ItemRegistry } from '@engine/config/item-registry';
import type { KeyRegistry } from '@engine/config/key-registry';
import { NATIVE_NPC_COUNT, type NpcRegistry } from '@engine/config/npc-registry';
import type { ObjectRegistry } from '@engine/config/object-registry';
import { logger } from '@runejs/common';
import { ItemConfig, encodeItemFile } from './item-codec';
import { NpcDefinition, encodeNpcFile } from './npc-codec';
import { ObjectDefinition, encodeObjectFile } from './object-codec';
import { SequenceDefinition, type SequenceFormat, decodeSequenceFile, encodeSequenceFile } from './sequence-codec';
import type { KindRegistry } from '@engine/config/kind-registries';
import type { ModCacheGroups } from '@engine/mods/cache-files';
import {
    BUILD_STAMP_FILE,
    type BuildInputs,
    type BuildStamp,
    CACHE_FILE,
    type VersionedGroup,
    brokenFiles,
    builderHash,
    builtFiles,
    hashFolder,
    readBuildStamp,
    staleInputs,
} from './build-stamp';
import { type GroupWrite, Js5Store, containerCrc, encodeGroupFiles } from './js5';

/**
 * Builds the game cache the client downloads from the items in config. The source cache supplies every index the
 * config does not describe; the item group (index 2, group 10) is encoded from the loaded items and the reference
 * table rewritten around it, and the result is written to the built directory the update server serves. The group's
 * version rises only when its bytes change, so an unchanged config produces an unchanged cache and the client
 * downloads nothing.
 */

export interface BuildCacheOptions {
    sourceCacheDir: string;
    builtCacheDir: string;
    items: { [key: string]: ItemDetails };
    registry: ItemRegistry;
    /** The server settings that shape the build (its mods, its sequence format): named when a read-only build refuses. */
    settings?: string;
    /** The mods loaded, each with its version and a remote one's commit: a build made with others is not used again. */
    mods?: string[];
    /**
     * The largest data file the clients this server admits take: MAX_DATA_FILE (the default, every 435 client's) or,
     * when the server admits only release 5 and later, MAX_DATA_FILE_V5 (dataFileLimit).
     */
    maxDataFile?: number;
    /** Songs and jingles added to the cache (data/music/songs.json and mods' cache/music), each a MIDI file at its own id. */
    songs?: BuiltSong[];
    /**
     * The game's soundbank (an SF2, from the server config's `soundbankPath`), served as archive 13 for the client's
     * own synthesizer. Absent: the cache has no archive 13, and clients play music as the 435 client did.
     */
    soundbank?: Buffer;
    /**
     * The NPCs' definitions from config (docs/MODS.md#config), with the registry that numbers them, for config group 9.
     * Absent: group 9 stays the source cache's.
     */
    npcs?: { definitions: Map<number, NpcDefinition>; registry: NpcRegistry };
    /**
     * The objects content defines (docs/MODS.md#config: mods' own), with the registry that numbers them, for config group
     * 6. The 435 objects go in byte for byte; without any defined, group 6 stays the source cache's.
     */
    objects?: { definitions: Map<number, ObjectDefinition>; registry: ObjectRegistry };
    /**
     * Mods' raw cache files, numbered (docs/MODS.md#cache): models, framemaps, frame groups and sounds each a group of their own,
     * and sequences. Group 12 is always the source cache's, byte for byte, which every 435 client reads. With
     * `sequenceFormat` 'newer' the build also writes group 64 (NEWER_SEQUENCE_GROUP): every sequence in the newer
     * format, the 435's re-encoded losslessly and the mods' as they are, which a client that reads the newer format
     * takes in group 12's place when the reference table lists it. Mods' sequences go only there.
     */
    modCache?: {
        groups: ModCacheGroups;
        sequences: KindRegistry;
        sequenceFormat: SequenceFormat;
        /** Config groups 14, 16 and 13's versions, needed when a mod brings varbits, varps or spot anims. */
        varbits?: KindRegistry;
        varps?: KindRegistry;
        spotanims?: KindRegistry;
    };
}

export interface BuiltSong {
    key: string;
    archive: 'song' | 'jingle';
    id: number;
    name: string;
    midi: Buffer;
}

export interface BuildCacheResult {
    /** False when the built directory already held this exact item group. */
    changed: boolean;
    /** The archives the build writes groups into: what a client must hold the server's copy of. */
    archives: number[];
    version: number;
    hash: string;
    /** The CRC the reference table holds for the item group. */
    crc: number;
    itemCount: number;
}

const ITEM_INDEX = 2;
const ITEM_GROUP = 10;
const NPC_INDEX = 2;
const NPC_GROUP = 9;
const OBJECT_GROUP = 6;
const SEQUENCE_GROUP = 12;
/**
 * Archive 2's group of every sequence in the newer format (docs/MODS.md#sequences-and-the-client): served beside group
 * 12 by a server with sequenceFormat 'newer'; its presence in the reference table tells the client to read it.
 */
export const NEWER_SEQUENCE_GROUP = 64;
const VARBIT_GROUP = 14;
const VARP_GROUP = 16;
const SPOTANIM_GROUP = 13;
const FRAME_INDEX = 0;
const FRAMEMAP_INDEX = 1;
const MODEL_INDEX = 7;
/** Archive 4: the sound effects, a group each (sound-codec). */
const SOUND_INDEX = 4;
const MAP_INDEX = 5;
/** A mod's model, framemap or frame group: its CRC, not its version, tells a client it changed. */
const MOD_GROUP_VERSION = 1;
const SONG_INDEX = 6;
const JINGLE_INDEX = 11;
// An added song's group version. The client tells a changed song by its CRC, which the reference table carries.
const SONG_VERSION = 1;
const GZIP = 2;
const SOUNDBANK_INDEX = 13;
/**
 * The most of the soundbank one archive 13 group holds. The client stores a group of at most 1,000,000 bytes
 * (CacheIndex) and refuses one that decompresses to 2,000,000 or more (CacheArchive.decompress): 950,000 raw bytes
 * still fit gzipped when a slice is all incompressible sample data.
 */
export const SOUNDBANK_SLICE = 950_000;
const SOUNDBANK_VERSION = 1;
/** A 435 client refuses a data file larger than this (Signlink): 50 MiB. */
export const MAX_DATA_FILE = 52_428_800;
/** Release 5 of the RuneJS client takes a data file up to 256 MiB. */
export const MAX_DATA_FILE_V5 = 268_435_456;
/** The first client release that takes MAX_DATA_FILE_V5. */
export const LARGE_DATA_FILE_RELEASE = 5;

/**
 * The largest data file a server may build: 256 MiB only when it admits release 5 and later alone
 * (minimumClientVersion), or only clients that send a release id at login, which all came after it
 * (minimumClientRelease); any older client, the 435's own included, refuses more than 50 MiB.
 */
export const dataFileLimit = (minimumClientVersion: number | undefined, minimumClientRelease?: number): number =>
    (minimumClientVersion ?? 0) >= LARGE_DATA_FILE_RELEASE || (minimumClientRelease ?? 0) > 0 ? MAX_DATA_FILE_V5 : MAX_DATA_FILE;
const MAX_GROUP_VERSION = 0xffff;

/**
 * One file per id up to the highest the registry has handed out (an item added live and folded sits in the live range,
 * above the counter); an id no item holds is an empty definition, one byte.
 */
/**
 * Where a built group ends: after the highest id loaded content uses, and never before the 435's own. Not at the
 * registry's counter: a mod's number registered there (GWD's items keep 11832) must not grow the group of a server that
 * does not load the mod, or that server's build differs from the one its registry records.
 */
const groupEnd = (ids: Iterable<number>, nativeCount: number): number => Math.max(nativeCount, ...[...ids].map(id => id + 1));

export const encodeItemGroup = (items: { [key: string]: ItemDetails }): { files: Buffer[]; hash: string } => {
    const byId = new Map<number, ItemDetails>();
    for (const item of Object.values(items)) {
        byId.set(item.gameId, item);
    }
    const files: Buffer[] = [];
    const end = groupEnd(byId.keys(), NATIVE_ITEM_COUNT);
    for (let id = 0; id < end; id++) {
        files.push(encodeItemFile(byId.get(id)?.definition ?? new ItemConfig()));
    }
    return { files, hash: createHash('sha1').update(encodeGroupFiles(files)).digest('hex') };
};

/**
 * The hash a group name is looked up by: Java's String.hashCode of the lower-cased name, as the client hashes it.
 */
export const nameHash = (name: string): number => {
    let hash = 0;
    for (const char of name.toLowerCase()) {
        hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
    }
    return hash;
};

/** One hash over every added song: its archive, id, name and bytes. Undefined for none. */
export const hashSongs = (songs: BuiltSong[] = []): string | undefined => {
    if (songs.length === 0) {
        return undefined;
    }
    const digest = createHash('sha1');
    for (const song of [...songs].sort((a, b) => a.archive.localeCompare(b.archive) || a.id - b.id)) {
        digest.update(`${song.archive}:${song.id}:${song.name}:`).update(song.midi);
    }
    return digest.digest('hex');
};

/** One file per NPC id up to the highest the NPC registry has handed out; an id no NPC holds is an empty definition. */
export const encodeNpcGroup = (definitions: Map<number, NpcDefinition>): { files: Buffer[]; hash: string } => {
    const files: Buffer[] = [];
    const end = groupEnd(definitions.keys(), NATIVE_NPC_COUNT);
    for (let id = 0; id < end; id++) {
        files.push(encodeNpcFile(definitions.get(id) ?? Object.assign(new NpcDefinition(), { gameId: id })));
    }
    return { files, hash: createHash('sha1').update(encodeGroupFiles(files)).digest('hex') };
};

/**
 * The object group: every 435 object's file as the source cache has it, and each object content defines encoded at its
 * registered id, up to the highest; an id neither has is an empty definition.
 */
export const encodeObjectGroup = (
    definitions: Map<number, ObjectDefinition>,
    nativeFiles: Map<number, Buffer>,
): { files: Buffer[]; hash: string } => {
    const files: Buffer[] = [];
    const end = groupEnd(definitions.keys(), nativeFiles.size);
    for (let id = 0; id < end; id++) {
        const defined = definitions.get(id);
        files.push(
            defined
                ? encodeObjectFile(defined)
                : (nativeFiles.get(id) ?? encodeObjectFile(Object.assign(new ObjectDefinition(), { gameId: id }))),
        );
    }
    return { files, hash: createHash('sha1').update(encodeGroupFiles(files)).digest('hex') };
};

/** The version a group's bytes have in its registry, or in the registry's live layer; undefined when neither records them. */
const recordedVersion = <G extends string>(registry: KeyRegistry<G>, group: G, hash: string): number | undefined => {
    const live = registry.liveLayer?.build(group);
    return registry.versionOf(group, hash) ?? (live?.hash === hash ? live.version : undefined);
};

/** Records a build in its registry when it is new there. */
const recordBuild = <G extends string>(registry: KeyRegistry<G>, group: G, version: number, hash: string): void => {
    if (registry.versionOf(group, hash) === undefined) {
        registry.setBuild(group, version, hash);
    }
};

/**
 * The version a group built from a registry's content gets: the one its registry records for these bytes (every
 * configuration a server runs records its own build), or the one the registry's live layer records; a new build's is
 * past every version either has, so no version is given to two contents. Only a writable registry (a developer's
 * machine) may record a new build, except one that committed keys moving on the deployed server made
 * (live-registry): its live layer records that one. `settings` says which server settings to build with.
 */
const groupVersion = <G extends string>(
    what: string,
    registry: KeyRegistry<G>,
    group: G,
    hash: string,
    registryFile: string,
    settings = 'these settings',
): number => {
    const recorded = recordedVersion(registry, group, hash);
    if (recorded !== undefined) {
        return recorded;
    }
    const live = registry.liveLayer?.build(group);
    const version = Math.max(registry.latestVersion(group), live?.version ?? 0) + 1;
    const moved = Object.keys(registry.liveLayer?.moves ?? {}).length > 0;
    if (registry.readonly && !registry.shuffled) {
        if (!moved) {
            throw new Error(
                `The ${what} built from config is not a build the registry records, and the registry is read-only here. ` +
                    `Run 'npm run cache:build' where the registry is writable, with ${settings}, and commit ${registryFile}.`,
            );
        }
        registry.liveLayer!.setBuild(group, version, hash);
    }
    if (version > MAX_GROUP_VERSION) {
        throw new Error(`The ${what}'s version would be ${version}, more than the client's 16-bit version can hold.`);
    }
    return version;
};

/** The soundbank as archive 13's groups: consecutive slices, each one file, which the client joins in id order. */
export const soundbankGroups = (soundbank: Buffer): Buffer[] => {
    const groups: Buffer[] = [];
    for (let at = 0; at < soundbank.length; at += SOUNDBANK_SLICE) {
        groups.push(soundbank.subarray(at, at + SOUNDBANK_SLICE));
    }
    return groups;
};

const hashBytes = (bytes: Buffer | undefined): string | undefined => (bytes ? createHash('sha1').update(bytes).digest('hex') : undefined);

/** The item archive always; the others a mod or an added song writes groups into, in index order. */
export const builtArchives = (songs: BuiltSong[] = [], modCache?: ModCacheGroups): number[] => [
    ...(modCache?.frames.size ? [FRAME_INDEX] : []),
    ...(modCache?.framemaps.size ? [FRAMEMAP_INDEX] : []),
    ITEM_INDEX,
    ...(modCache?.sounds.size ? [SOUND_INDEX] : []),
    ...(modCache?.squares.size ? [MAP_INDEX] : []),
    ...(songs.some(song => song.archive === 'song') ? [SONG_INDEX] : []),
    ...(modCache?.models.size ? [MODEL_INDEX] : []),
    ...(songs.some(song => song.archive === 'jingle') ? [JINGLE_INDEX] : []),
];

/**
 * Group 64: every sequence in the newer format, file id = sequence id, each mod's at its registered id, up to the
 * highest. Every 435 sequence (group 12's file) is re-encoded losslessly (sequence-codec.test); an id neither has is an
 * empty definition.
 */
export const encodeNewerSequenceGroup = (
    nativeFiles: Map<number, Buffer>,
    modSequences: Map<number, SequenceDefinition>,
): { files: Buffer[]; hash: string } => {
    const files: Buffer[] = [];
    const end = groupEnd(modSequences.keys(), nativeFiles.size);
    for (let id = 0; id < end; id++) {
        const native = nativeFiles.get(id);
        const sequence =
            modSequences.get(id) ??
            (native ? decodeSequenceFile(id, native, '435') : Object.assign(new SequenceDefinition(), { gameId: id }));
        files.push(encodeSequenceFile(sequence, 'newer'));
    }
    return { files, hash: createHash('sha1').update(encodeGroupFiles(files)).digest('hex') };
};

/**
 * A config group with mods' files added: the source cache's files byte for byte, each mod's at its registered id, an
 * id neither has an empty definition (a lone 0, which the client reads as one with nothing set).
 */
export const encodeAppendedGroup = (nativeFiles: Map<number, Buffer>, modFiles: Map<number, Buffer>): { files: Buffer[]; hash: string } => {
    const end = Math.max(nativeFiles.size, ...[...modFiles.keys()].map(id => id + 1));
    const files = Array.from({ length: end }, (_, id) => modFiles.get(id) ?? nativeFiles.get(id) ?? Buffer.from([0]));
    return { files, hash: createHash('sha1').update(encodeGroupFiles(files)).digest('hex') };
};

/**
 * A mod's map squares into archive 5, which the client asks for by name: a 435 square's two groups are replaced where
 * they are, keeping their ids; a new square's take the next free ids, in the squares' order, so a build is repeatable.
 * Unencrypted: the server sends zero keys for a mod's square, and the client then reads it plain.
 */
const writeSquares = (store: Js5Store, squares: Map<string, { map: Buffer; locs: Buffer }>): void => {
    if (!squares.size) {
        return;
    }
    const table = store.referenceTable(MAP_INDEX);
    const byName = new Map([...table.groups].map(([id, group]) => [group.nameHash, id]));
    let next = Math.max(...table.groups.keys()) + 1;
    const writes: GroupWrite[] = [];
    for (const [square, { map, locs }] of [...squares].sort(([a], [b]) => a.localeCompare(b))) {
        for (const [name, file] of [
            [`m${square}`, map],
            [`l${square}`, locs],
        ] as const) {
            const hash = nameHash(name);
            writes.push({
                groupId: byName.get(hash) ?? next++,
                files: [file],
                version: MOD_GROUP_VERSION,
                compression: GZIP,
                nameHash: hash,
            });
        }
    }
    store.replaceGroups(MAP_INDEX, writes);
};

/** One digest over the mods' raw groups and the sequence format, for the build stamp. */
const hashModCache = (modCache: BuildCacheOptions['modCache']): string | undefined => {
    if (!modCache) {
        return undefined;
    }
    const { groups, sequenceFormat } = modCache;
    if (
        !groups.models.size &&
        !groups.framemaps.size &&
        !groups.frames.size &&
        !groups.sequences.size &&
        !groups.squares.size &&
        !groups.varbits.size &&
        !groups.varps.size &&
        !groups.spotanims.size &&
        !groups.sounds.size &&
        sequenceFormat === '435'
    ) {
        return undefined;
    }
    // 'newer' names where the newer sequences go: a cache built when group 12 held them is not this layout
    const digest = createHash('sha1').update(sequenceFormat === 'newer' ? `newer:group${NEWER_SEQUENCE_GROUP}` : sequenceFormat);
    const ordered = <T>(map: Map<number, T>) => [...map].sort((a, b) => a[0] - b[0]);
    for (const [id, model] of ordered(groups.models)) digest.update(`m${id}:`).update(model);
    for (const [id, framemap] of ordered(groups.framemaps)) digest.update(`fm${id}:`).update(framemap);
    for (const [id, frames] of ordered(groups.frames))
        for (const [file, frame] of ordered(frames)) digest.update(`f${id}/${file}:`).update(frame);
    for (const [id, sequence] of ordered(groups.sequences)) digest.update(`s${id}:`).update(encodeSequenceFile(sequence, 'newer'));
    for (const [id, varbit] of ordered(groups.varbits)) digest.update(`vb${id}:`).update(varbit);
    for (const [id, varp] of ordered(groups.varps)) digest.update(`vp${id}:`).update(varp);
    for (const [id, spot] of ordered(groups.spotanims)) digest.update(`sa${id}:`).update(spot);
    for (const [id, sound] of ordered(groups.sounds)) digest.update(`so${id}:`).update(sound);
    for (const [square, { map, locs }] of [...groups.squares].sort(([a], [b]) => a.localeCompare(b))) {
        digest.update(`m${square}:`).update(map).update(`l${square}:`).update(locs);
    }
    return digest.digest('hex');
};

/**
 * An added song may not take a group the source cache already has (it would silently replace one of the game's
 * songs or jingles), nor a song's name hash (the client finds songs by name too, and two would be ambiguous).
 */
const refuseSongClashes = (store: Js5Store, songs: BuiltSong[]): void => {
    const tables = { song: store.referenceTable(SONG_INDEX), jingle: store.referenceTable(JINGLE_INDEX) };
    for (const song of songs) {
        const table = tables[song.archive];
        if (table.groups.has(song.id)) {
            throw new Error(`${song.key}: ${song.archive} ${song.id} is already one of the game's ${song.archive}s.`);
        }
        if (song.archive === 'song') {
            const hash = nameHash(song.name);
            const named = [...table.groups].find(([, group]) => group.nameHash === hash);
            if (named) {
                throw new Error(`${song.key}: the name "${song.name}" hashes like song ${named[0]}'s, which the client would confuse.`);
            }
        }
    }
};

/**
 * Builds when the built directory is not this config's. With a read-only registry (the deployed server, CI) the
 * registry must already record this exact group: a changed group needs a new version, which only a writable
 * registry, on a developer's machine, may hand out and commit.
 */
export const buildCache = (options: BuildCacheOptions): BuildCacheResult => {
    const { registry, builtCacheDir } = options;
    const { files, hash } = encodeItemGroup(options.items);
    const itemCount = files.length;

    const music = hashSongs(options.songs);
    const soundbank = hashBytes(options.soundbank);
    const npcGroup = options.npcs && encodeNpcGroup(options.npcs.definitions);
    const objectGroup =
        options.objects && options.objects.definitions.size > 0
            ? encodeObjectGroup(options.objects.definitions, Js5Store.open(options.sourceCacheDir).groupFiles(2, OBJECT_GROUP))
            : undefined;
    const archives = builtArchives(options.songs, options.modCache?.groups);
    const modCacheHash = hashModCache(options.modCache);
    // Mods' sequences only ever go into group 64: a server on the 435 format cannot serve them
    if (options.modCache?.sequenceFormat !== 'newer' && options.modCache?.groups.sequences.size) {
        throw new Error(
            "Mods bring sequences, which only group 64 holds: set the server config's sequenceFormat to 'newer' (with the client release that reads it).",
        );
    }
    const sequenceGroup =
        options.modCache?.sequenceFormat === 'newer'
            ? encodeNewerSequenceGroup(
                  Js5Store.open(options.sourceCacheDir).groupFiles(2, SEQUENCE_GROUP),
                  options.modCache.groups.sequences,
              )
            : undefined;
    // Config groups 14, 16 and 13 when a mod brings varbits, varps or spot anims, each versioned in its kind's registry
    const varGroups = (['varbits', 'varps', 'spotanims'] as const).flatMap(kind => {
        const modFiles = options.modCache?.groups[kind];
        if (!modFiles?.size) {
            return [];
        }
        const registry = options.modCache![kind];
        if (!registry) {
            throw new Error(`A mod brings ${kind}, but the build was given no ${kind} registry for the group's version.`);
        }
        const group = { varbits: VARBIT_GROUP, varps: VARP_GROUP, spotanims: SPOTANIM_GROUP }[kind];
        return [{ kind, group, registry, ...encodeAppendedGroup(Js5Store.open(options.sourceCacheDir).groupFiles(2, group), modFiles) }];
    });
    const maxDataFile = options.maxDataFile ?? MAX_DATA_FILE;
    const inputs: BuildInputs = {
        builder: builderHash(),
        source: hashFolder(options.sourceCacheDir),
        mods: options.mods ?? [],
        hash,
        music,
        soundbank,
        npcs: npcGroup?.hash,
        objects: objectGroup?.hash,
        modCache: modCacheHash,
        versions: {
            items: recordedVersion(registry, 'items', hash),
            npcs: npcGroup && recordedVersion(options.npcs!.registry, 'npcs', npcGroup.hash),
            objects: objectGroup && recordedVersion(options.objects!.registry, 'objects', objectGroup.hash),
            sequences: sequenceGroup && recordedVersion(options.modCache!.sequences, 'sequences', sequenceGroup.hash),
            ...Object.fromEntries(varGroups.map(({ kind, registry, hash }) => [kind, recordedVersion(registry, kind, hash)])),
        },
    };
    const stamp = readBuildStamp(builtCacheDir);
    if (stamp) {
        // A build made for clients that take more is not served to ones that do not
        const tooLarge = (statSync(join(builtCacheDir, 'main_file_cache.dat2'), { throwIfNoEntry: false })?.size ?? 0) > maxDataFile;
        const stale = [...staleInputs(stamp, inputs), ...(tooLarge ? ['the largest data file allowed'] : [])];
        const broken = stale.length ? [] : brokenFiles(builtCacheDir, stamp);
        if (!stale.length && !broken.length) {
            return { changed: false, archives, version: stamp.version, hash, crc: stamp.crc, itemCount };
        }
        logger.info(
            stale.length
                ? `The cache in ${builtCacheDir} was built from something else (${stale.join(', ')}): building it again.`
                : `The cache in ${builtCacheDir} is not as it was built (${broken.join(', ')}): building it again.`,
        );
    }

    const settings = options.settings;
    const version = groupVersion('item group', registry, 'items', hash, 'data/config/item-registry.json', settings);
    const npcVersion =
        npcGroup && groupVersion('NPC group', options.npcs!.registry, 'npcs', npcGroup.hash, 'data/config/npc-registry.json', settings);
    const sequenceVersion =
        sequenceGroup &&
        groupVersion(
            'sequence group',
            options.modCache!.sequences,
            'sequences',
            sequenceGroup.hash,
            'data/config/registry/sequences.json',
            settings,
        );
    const objectVersion =
        objectGroup &&
        groupVersion('object group', options.objects!.registry, 'objects', objectGroup.hash, 'data/config/object-registry.json', settings);

    const store = Js5Store.open(options.sourceCacheDir);
    refuseSongClashes(store, options.songs ?? []);
    const crc = store.replaceGroup(ITEM_INDEX, ITEM_GROUP, files, version, 1);
    if (npcGroup) {
        store.replaceGroup(NPC_INDEX, NPC_GROUP, npcGroup.files, npcVersion!, 1);
    }
    if (objectGroup) {
        store.replaceGroup(NPC_INDEX, OBJECT_GROUP, objectGroup.files, objectVersion!, 1);
    }
    if (sequenceGroup) {
        store.replaceGroup(NPC_INDEX, NEWER_SEQUENCE_GROUP, sequenceGroup.files, sequenceVersion!, 1);
    }
    const versions: Partial<Record<VersionedGroup, number>> = {
        items: version,
        npcs: npcVersion,
        objects: objectVersion,
        sequences: sequenceVersion,
    };
    for (const varGroup of varGroups) {
        const { kind, group, registry: varRegistry, files: groupFiles, hash: groupHash } = varGroup;
        const varVersion = groupVersion(`${kind} group`, varRegistry, kind, groupHash, `data/config/registry/${kind}.json`, settings);
        store.replaceGroup(NPC_INDEX, group, groupFiles, varVersion, 1);
        recordBuild(varRegistry, kind, varVersion, groupHash);
        versions[kind] = varVersion;
    }
    // A mod's models, framemaps, frame groups and sounds are groups of their own; the CRC tells a client one changed.
    const modGroups = options.modCache?.groups;
    const writeAll = (index: number, groups: Map<number, Buffer[] | Map<number, Buffer>>) =>
        groups.size &&
        store.replaceGroups(
            index,
            [...groups].map(([groupId, files]) => ({ groupId, files, version: MOD_GROUP_VERSION, compression: GZIP })),
        );
    if (modGroups) {
        writeAll(MODEL_INDEX, new Map([...modGroups.models].map(([id, model]) => [id, [model]])));
        writeAll(FRAMEMAP_INDEX, new Map([...modGroups.framemaps].map(([id, framemap]) => [id, [framemap]])));
        writeAll(FRAME_INDEX, modGroups.frames);
        writeAll(SOUND_INDEX, new Map([...modGroups.sounds].map(([id, sound]) => [id, [sound]])));
        writeSquares(store, modGroups.squares);
    }
    for (const song of options.songs ?? []) {
        if (song.archive === 'song') {
            store.replaceGroup(SONG_INDEX, song.id, [song.midi], SONG_VERSION, GZIP, { nameHash: nameHash(song.name) });
        } else {
            store.replaceGroup(JINGLE_INDEX, song.id, [song.midi], SONG_VERSION, GZIP);
        }
    }
    if (options.soundbank) {
        if (store.hasIndex(SOUNDBANK_INDEX)) {
            throw new Error(`The source cache already has an index ${SOUNDBANK_INDEX}; the soundbank needs it to itself.`);
        }
        store.createIndex(SOUNDBANK_INDEX, GZIP);
        soundbankGroups(options.soundbank).forEach((slice, group) => {
            store.replaceGroup(SOUNDBANK_INDEX, group, [slice], SOUNDBANK_VERSION, GZIP);
        });
    }
    if (store.dataSize > maxDataFile) {
        throw new Error(
            `The built cache's data file would be ${store.dataSize} bytes, more than the client takes (${maxDataFile}).` +
                (maxDataFile < MAX_DATA_FILE_V5
                    ? ` Release ${LARGE_DATA_FILE_RELEASE} and later take ${MAX_DATA_FILE_V5}: set the server config's minimumClientRelease (or minimumClientVersion to ${LARGE_DATA_FILE_RELEASE}) with such a release.`
                    : ''),
        );
    }

    mkdirSync(builtCacheDir, { recursive: true });
    // A cache file an earlier build wrote and this one does not (archive 13, once its soundbank is gone) must go.
    // The stamp goes first and comes back last, so a build that is cut short has none.
    rmSync(join(builtCacheDir, BUILD_STAMP_FILE), { force: true });
    for (const name of readdirSync(builtCacheDir).filter(name => CACHE_FILE.test(name))) {
        rmSync(join(builtCacheDir, name));
    }
    // Files beside the cache (file names, map keys) come along; the cache files themselves are written fresh.
    cpSync(options.sourceCacheDir, builtCacheDir, {
        recursive: true,
        filter: source => !CACHE_FILE.test(source.split(/[\\/]/).pop() ?? ''),
    });
    store.write(builtCacheDir);
    const written: BuildStamp = { ...inputs, versions, version, crc, itemCount, files: builtFiles(builtCacheDir) };
    writeFileSync(join(builtCacheDir, BUILD_STAMP_FILE), `${JSON.stringify(written, null, 4)}\n`);

    recordBuild(registry, 'items', version, hash);
    if (npcGroup) {
        recordBuild(options.npcs!.registry, 'npcs', npcVersion!, npcGroup.hash);
    }
    if (objectGroup) {
        recordBuild(options.objects!.registry, 'objects', objectVersion!, objectGroup.hash);
    }
    if (sequenceGroup) {
        recordBuild(options.modCache!.sequences, 'sequences', sequenceVersion!, sequenceGroup.hash);
    }
    for (const [namespace, bytes] of Object.entries(options.modCache?.groups.bytes ?? {})) {
        logger.info(`The mod ${namespace}'s raw cache files: ${bytes} bytes before compression.`);
    }
    logger.info(
        `Built the item cache: ${itemCount} ids, group version ${version}` +
            `${options.songs?.length ? `, and ${options.songs.length} added song(s)` : ''}` +
            `${options.soundbank ? `, and the soundbank (${soundbankGroups(options.soundbank).length} groups)` : ''}` +
            `${npcGroup ? `, and ${npcGroup.files.length} NPCs (group version ${npcVersion})` : ''}` +
            `${objectGroup ? `, and ${options.objects!.definitions.size} objects content defines (group version ${objectVersion})` : ''}, into ${builtCacheDir}.`,
    );
    return { changed: true, archives, version, hash, crc, itemCount };
};

/**
 * The CRC of every index's reference table in a cache, by index: what the update server's CRC table lists and what
 * a client sends at login for the cache it holds (its `crc8` per archive).
 */
export const referenceTableCrcs = (cacheDir: string): number[] => {
    const store = Js5Store.open(cacheDir);
    const crcs: number[] = [];
    for (let index = 0; index < 255; index++) {
        const stored = store.read(255, index);
        if (!stored) {
            break;
        }
        crcs.push(containerCrc(stored, false) | 0);
    }
    return crcs;
};
