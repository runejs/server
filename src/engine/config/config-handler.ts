import { readFileSync } from 'fs';
import 'json5/lib/register';
import type { ItemPresetConfiguration } from '@engine/config/item-config';
import { type ItemDetails, type LoadedItems, loadItemConfigurations, resolveItem } from '@engine/config/item-config';
import { dataPath } from '@engine/config/data-dir';
import { DynamicItemLedger, DynamicItems, type ItemNumbers, ProvisionalItemIds } from '@engine/config/dynamic-items';
import type { Item } from '@engine/world/items/item';
import { ItemFamilies, loadItemFamilies } from '@engine/world/items/item-families';
import { type ItemEdit, ItemEdits, overlayConfig } from '@engine/config/item-edits';
import { type ItemAddition, ItemAdditions } from '@engine/config/item-additions';
import { type EquipmentLimits, computeEquipmentLimits } from '@engine/config/equipment-limits';
import { Js5Store } from '@engine/cache/js5';
import { useItemRegistry } from '@engine/config/item-keys';
import { ItemRegistry, registryOptionsFromEnv } from '@engine/config/item-registry';
import { join } from 'path';
import { canonRoot } from '@engine/config/canon-root';
import { LiveRegistry, hoursSincePull, liveRegistryPath, settleLiveNumbers } from '@engine/config/live-registry';
import { NpcRegistry, npcRegistryOptionsFromEnv } from '@engine/config/npc-registry';
import { ObjectRegistry, objectRegistryOptionsFromEnv } from '@engine/config/object-registry';
import { loadObjectConfigurations } from '@engine/config/object-config';
import { type CacheRef, type RefResolver, kindRefResolver, nativeRefsOnly } from '@engine/config/cache-refs';
import { type BossOverlay, loadBossOverlays } from '@engine/mods/boss-overlays';
import { placeModSquares, squareClaimProblems } from '@engine/mods/map-squares';
import { modScenerySpawns } from '@engine/world/config/scenery-spawns';
import { modMultiwayZones } from '@engine/world/config/combat-areas';
import { nameHash } from '@engine/cache/build-cache';
import { CACHE_KINDS, type CacheKind, KindRegistry, kindRegistryOptionsFromEnv, kindRegistryPath } from '@engine/config/kind-registries';
import {
    type ModCacheFiles,
    type ModCacheGroups,
    emptyModCacheGroups,
    numberModCacheFiles,
    readModCacheFiles,
} from '@engine/mods/cache-files';
import { NATIVE_OBJECT_PREFIX } from '@engine/config/object-cache-config';
import { type ObjectDefinition, decodeObjectFile, objectConfigFromDefinition } from '@engine/cache/object-codec';
import { type NpcDefinition, npcConfigFromDefinition } from '@engine/cache/npc-codec';

export { gameId } from '@engine/config/item-keys';
import type { ItemSpawn } from '@engine/config/item-spawn-config';
import { loadItemSpawnConfigurations } from '@engine/config/item-spawn-config';
import type { MusicTrack } from '@engine/config/music-regions-config';
import { loadMusicRegionConfigurations } from '@engine/config/music-regions-config';
import { type NewPlayerKit, emptyKit, loadNewPlayerKit } from '@engine/config/new-player-config';
import type { NpcDetails, NpcPresetConfiguration } from '@engine/config/npc-config';
import { loadNpcConfigurations } from '@engine/config/npc-config';
import type { NpcSpawn } from '@engine/config/npc-spawn-config';
import { loadNpcSpawnConfigurations } from '@engine/config/npc-spawn-config';
import type { Shop } from '@engine/config/shop-config';
import { loadShopConfigurations } from '@engine/config/shop-config';
import { questMap } from '@engine/plugins/loader';
import type { Quest } from '@engine/world/actor/player/quest';
import { logger } from '@runejs/common';
import { modSources, definedKeyProblem, namedKeyProblem } from '@engine/mods/content';
import { type Mod, ModError, loadMods } from '@engine/mods/manifest';
import {
    DEFAULT_MODS_CACHE_DIR,
    DEFAULT_MODS_LOCK_PATH,
    locateMods,
    parseModsConfig,
    readModsLock,
} from '@engine/mods/sources';
import { type Song, SongRegistry, loadAddedSongs } from './song-registry';
import { MusicPlaces, MusicPlacesFileSchema, loadMusicPlaces } from '@engine/world/sound/music-places';
import { JingleEvents, JinglesFileSchema, namedGameJingles } from '@engine/world/sound/jingles';
import { SoundNames } from '@engine/config/sound-names';
import type { Position } from '@engine/world/position';
import type { LandscapeObject, NpcConfig, ObjectConfig, XteaRegion } from '@runejs/filestore';
import { loadXteaRegionFiles } from '@runejs/filestore';
import { serverConfig } from '@server/game/game-server';
import _ from 'lodash';

export let itemMap: { [key: string]: ItemDetails };
export let itemGroupMap: Record<string, Record<string, boolean>>;
export let itemIdMap: { [key: number]: string };

/**
 * Items content adds while the server runs (quest items), once something has opened their ledger with
 * `useDynamicItems`. They live in `itemMap` and `itemIdMap` like every other item.
 */
export let dynamicItems: DynamicItems | null = null;

/** Opens the ledger at `path` and makes declared items part of the item maps. Again with the same path, a no-op. */
export const useDynamicItems = (path: string): DynamicItems => {
    if (!dynamicItems || dynamicItemLedgerPath !== path) {
        dynamicItems = new DynamicItems(
            DynamicItemLedger.load(path, itemNumbers),
            new ProvisionalItemIds(itemNumbers),
            () => ({ items: itemMap, itemIds: itemIdMap }),
            equipmentLimits,
        );
        dynamicItems.onChange((item, previousId) => dynamicItemListeners.forEach(listener => listener(item, previousId)));
        dynamicItemLedgerPath = path;
    }
    return dynamicItems;
};
let dynamicItemLedgerPath: string | null = null;
let limitsFor: { items: object; limits: EquipmentLimits } | null = null;
/** The items as the files give them, without anything added or edited live: what the game's own items allow. */
let committedItems: ItemDetails[] = [];

/**
 * What the game's own items allow, for judging the stats of a quest item, or of a static item changed or added live;
 * computed once per load of the item configs, from the committed items only, so a live item never widens the range.
 */
export const equipmentLimits = (): EquipmentLimits => {
    if (limitsFor?.items !== committedItems) {
        const staticItems = committedItems;
        const styleTables = JSON.parse(readFileSync(dataPath('config', 'combat-styles.json'), 'utf8'));
        const sequences =
            Js5Store.open(serverConfig?.cacheDir || 'cache')
                .referenceTable(2)
                .groups.get(SEQUENCE_GROUP)?.children.length ?? 0;
        limitsFor = { items: committedItems, limits: computeEquipmentLimits(staticItems, styleTables, sequences) };
    }
    return limitsFor.limits;
};
/** Index 2's group of animation sequences. */
const SEQUENCE_GROUP = 12;
const dynamicItemListeners: ((item: ItemDetails, previousId?: number) => void)[] = [];

/** Hears of every item content declares or changes, with the id it had before if it moved. */
export const onDynamicItem = (listener: (item: ItemDetails, previousId?: number) => void): void => {
    dynamicItemListeners.push(listener);
};

/** Which key an item id is, and which id a key is, for saves; see `saved-items.ts`. */
export const itemIdentity = {
    // A key an item added live had before a rename resolves to the item it is now.
    idOf: (key: string): number | undefined => (itemMap[key] ?? itemMap[itemAdditions?.current(key) ?? key])?.gameId,
    keyOf: (id: number): string | undefined => itemIdMap[id],
    settle: (item: Item): Item => itemFamilies.settle(item),
};

/** Items whose look follows their data (Barrows pieces and their stages): `data/config/item-families.json`. */
export let itemFamilies = new ItemFamilies();

/** Live edits to static items, once something has opened their file with `useLiveItems`. */
export let itemEdits: ItemEdits | null = null;
/** Static items added live, once something has opened their file with `useLiveItems`. */
export let itemAdditions: ItemAdditions | null = null;
const itemChangeListeners: ((item: ItemDetails) => void)[] = [];

/** Hears of every static item that changed or appeared while the game runs (a live edit or addition, or the files read again). */
export const onItemChanged = (listener: (item: ItemDetails) => void): void => {
    itemChangeListeners.push(listener);
};

/** Opens the live edits and additions kept at these paths and lays them over the items. */
export const useLiveItems = async (editsPath: string, additionsPath: string): Promise<string[]> => {
    itemEdits = ItemEdits.load(editsPath);
    itemAdditions = ItemAdditions.load(additionsPath);
    return reloadItems();
};

/** Static items added live and not in the built cache (not folded), notes included: no client's cache has them. */
export const liveAddedKeys = (): string[] => Object.keys(itemAdditions?.ids() ?? {}).filter(key => !itemRegistry?.has(key));

/** Every static item the built cache does not describe as the server holds it: edited or added live, notes included. */
export const liveItemKeys = (): string[] => [...new Set([...(itemEdits?.keys() ?? []), ...liveAddedKeys()])];

let liveQueue: Promise<unknown> = Promise.resolve();

/** Runs live item changes one at a time: each reads what the one before it wrote. */
export const liveItemChange = <T>(work: () => Promise<T>): Promise<T> => {
    const run = liveQueue.then(work, work);
    liveQueue = run.catch(() => undefined);
    return run;
};

/** A change to judge before it is kept: an item to add, with the ids it would get, or an edit to lay on. */
export interface LiveItemChange {
    add?: { key: string; addition: ItemAddition; ids: Record<string, number> };
    edit?: { key: string; edit: ItemEdit };
}

/**
 * The items as the files, the live additions and the live edits give them, with `change` too, without putting them
 * in place: what `applyItems` then uses. The registry read is a copy (never written) seeded with the additions' ids;
 * an addition whose key the registry has at the same id has been folded into the files, at another id it is an error.
 */
export const loadLiveItems = async (change: LiveItemChange = {}): Promise<LoadedItems> => {
    const registry = new ItemRegistry(itemRegistry.toJSON(), { readonly: true });
    const ids = { ...(itemAdditions?.ids() ?? {}), ...(change.add?.ids ?? {}) };
    for (const [key, id] of Object.entries(ids)) {
        const committed = registry.idOf(key);
        if (committed !== undefined && committed !== id) {
            throw new Error(`${key} was added live as ${id}, but the registry has it as ${committed}.`);
        }
        if (committed === undefined) {
            registry.seed(key, id);
        }
    }
    const additions: Record<string, ItemAddition> = { ...(itemAdditions?.all() ?? {}) };
    if (change.add) {
        additions[change.add.key] = change.add.addition;
    }
    const edits: Record<string, ItemEdit> = { ...(itemEdits?.all() ?? {}) };
    if (change.edit) {
        edits[change.edit.key] = overlayConfig(edits[change.edit.key] ?? {}, change.edit.edit);
    }
    const configs = Object.fromEntries(Object.entries(additions).map(([key, addition]) => [key, addition.config]));
    try {
        return await loadItemConfigurations(
            dataPath('config', 'items'),
            registry,
            edits,
            configs,
            modSources(activeMods, 'items'),
            cacheRef,
        );
    } catch (error) {
        throw new Error(`The items could not be read again: ${(error as Error).message}`);
    }
};

/**
 * Puts every item of `loaded` that is new or came out different in place, and tells the listeners. Ids do not move;
 * a quest item, which the configs do not hold, is left alone.
 */
export const applyItems = (loaded: LoadedItems): string[] => {
    const families = loadItemFamilies(dataPath('config', 'item-families.json'), loaded.items);
    // An item added live that no longer loads under its key was renamed: its old key goes (its id stays, under the new).
    for (const key of Object.keys(itemMap).filter(key => !loaded.items[key] && isLiveAddition(key))) {
        if (itemIdMap[itemMap[key].gameId] === key) {
            delete itemIdMap[itemMap[key].gameId];
        }
        delete itemMap[key];
        for (const members of Object.values(itemGroupMap)) {
            delete members[key];
        }
    }
    const changed = Object.keys(loaded.items).filter(
        key => !itemMap[key] || JSON.stringify(itemMap[key]) !== JSON.stringify(loaded.items[key]),
    );
    for (const key of changed) {
        const item = loaded.items[key];
        itemMap[key] = item;
        itemIdMap[item.gameId] = key;
        for (const members of Object.values(itemGroupMap)) {
            delete members[key];
        }
        for (const group of item.groups ?? []) {
            (itemGroupMap[group] ??= {})[key] = true;
        }
    }
    if (changed.length) {
        itemFamilies = families;
        for (const key of changed) {
            for (const listener of itemChangeListeners) {
                listener(itemMap[key]);
            }
        }
    }
    return changed;
};

/** Whether a key is an item added live, or was one before a rename. */
const isLiveAddition = (key: string): boolean => itemAdditions?.idOf(key) !== undefined || itemAdditions?.current(key) !== key;

/** The item numbers a running server gave, beside the canon: items added live and canon quest items, number to key. */
const readLiveItemNumbers = (): Map<number, string> => {
    const numbers = new Map<number, string>();
    for (const [key, id] of Object.entries(ItemAdditions.load(join(canonRoot(), 'item-additions.json')).ids())) {
        numbers.set(id, key);
    }
    for (const [key, id] of Object.entries(DynamicItemLedger.load(join(canonRoot(), 'ids.json')).toJSON().items)) {
        numbers.set(id, key);
    }
    return numbers;
};

/** The item registry's live layer, beside the canon (live-registry). */
export let itemLiveLayer: LiveRegistry = LiveRegistry.inMemory();

/**
 * Settles the item registry against the numbers a running server gave, before any new key is numbered: a committed
 * key whose number a live item holds moves (recorded beside the canon on the deployed server, folded and saved on a
 * writable one), and from here no key is given a number a live or quest item holds (docs/MODS.md#numbering).
 */
const settleLiveItemNumbers = (registry: ItemRegistry): void => {
    const live = readLiveItemNumbers();
    itemLiveLayer = LiveRegistry.load(liveRegistryPath(canonRoot(), 'items'));
    const moved = settleLiveNumbers(registry, live, itemLiveLayer);
    if (moved.length) {
        logger.warn(
            `${moved.length} committed item(s) held numbers a running server gave live or quest items, and moved: ${moved.join(', ')}.`,
        );
    }
    registry.holdElsewhere(id => live.has(id) || (itemAdditions?.holdsId(id) ?? false) || (dynamicItems?.holdsId(id) ?? false));
    registry.attachLive(itemLiveLayer);
    if (!registry.readonly && live.size) {
        const hours = hoursSincePull(canonRoot());
        if (hours === null || hours > PULL_HINT_HOURS) {
            logger.warn(
                `The canon here was ${hours === null ? 'never pulled' : `last pulled ${Math.floor(hours)} hours ago`}: ` +
                    'run deploy/host/canon.sh pull before numbering new items, or a number may collide with one the server gave.',
            );
        }
    }
};

/** How old a canon pull may be before a writable build says to pull again. */
const PULL_HINT_HOURS = 12;

/** The one item allocator: the lowest number no item holds, committed, live or a quest's (docs/MODS.md#numbering). */
const itemNumbers: ItemNumbers = skip => itemRegistry.lowestFree(undefined, skip);

/** Reads the item configs again, with the live additions and edits, and puts what came out new or different in place. */
export const reloadItems = async (): Promise<string[]> => applyItems(await loadLiveItems());

let modelCount: number | null = null;

/** How many models the cache has: ids below it exist. */
export const cacheModelCount = (): number => {
    modelCount ??= Js5Store.open(serverConfig?.cacheDir || 'cache').referenceTable(MODEL_INDEX).groups.size;
    return modelCount;
};
/** The cache's model index. */
const MODEL_INDEX = 7;
export let itemRegistry: ItemRegistry;
export let npcRegistry: NpcRegistry;
/** Every NPC's definition, by id, from the configs: what group 9 is built from. */
export let npcDefinitions = new Map<number, NpcDefinition>();
const npcRegistryPath = (): string => dataPath('config', 'npc-registry.json');

/** The mods that loaded, in load order (none until the configs load). */
export let activeMods: Mod[] = [];
/** Where mods are, when the server config names no `modsDir`. */
const DEFAULT_MODS_DIR = 'mods';

const itemRegistryPath = (): string => dataPath('config', 'item-registry.json');
export let objectMap: { [key: number]: ObjectConfig };
export let objectRegistry: ObjectRegistry;
/** Objects content defines (mods'), by id: what group 6 gains over the 435 cache's. */
export let objectDefinitions = new Map<number, ObjectDefinition>();
let objectIds: Record<string, number> = {};
/** The source cache's object files, by id: the 435 objects, read as they are. */
let nativeObjectFiles = new Map<number, Buffer>();
const NATIVE_OBJECT_GROUP = 6;
/** Archive 5, the map squares, named m<x>_<y> and l<x>_<y>. */
const MAP_INDEX = 5;
const objectRegistryPath = (): string => dataPath('config', 'object-registry.json');

/** The zones the mods make multi-way (their config/combat-areas), with the game's own. */
export let modMultiway: Set<string> = new Set();

/** The scenery the mods spawn (their config/scenery-spawns), placed with the game's own. */
export let modScenery: LandscapeObject[] = [];

/** The mods' overlays on the game's bosses, by boss key: what plays through the fight and as it falls. */
export let bossOverlays = new Map<string, BossOverlay>();

/** The registries of models, frame groups, framemaps, sequences, songs and jingles (docs/MODS.md#numbering). */
export let kindRegistries: Record<CacheKind, KindRegistry>;
/** Every mod's raw cache files, numbered and their references rewritten: what the build writes for them. */
export let modCacheGroups: ModCacheGroups = emptyModCacheGroups();
/** Resolves a config's model, sequence, varbit or varp references (cache-refs), once the kinds are numbered. */
let cacheRef: RefResolver = nativeRefsOnly;
/** Jagex's names for the 435's sound effects (sound-names.ts): `rs:sound/<name>` in configs and hooks. */
export let soundNames = new SoundNames(new Map());

export function saveKindRegistriesIfDirty(): void {
    for (const registry of Object.values(kindRegistries ?? {})) {
        if (registry.dirty && !registry.shuffled) {
            registry.save(kindRegistryPath(dataPath(), registry.cacheKind));
            logger.info(`Saved ${kindRegistryPath(dataPath(), registry.cacheKind)}.`);
        }
    }
}

export function saveObjectRegistryIfDirty(): void {
    if (objectRegistry?.dirty && !objectRegistry.shuffled) {
        objectRegistry.save(objectRegistryPath());
        logger.info(`Saved ${objectRegistryPath()}.`);
    }
}
export let itemPresetMap: ItemPresetConfiguration;
export let npcMap: { [key: string]: NpcDetails };
export let npcIdMap: { [key: number]: string };
export let npcPresetMap: NpcPresetConfiguration;
export let npcSpawns: NpcSpawn[] = [];
export let musicRegions: MusicTrack[] = [];
/** Every song and jingle by key, the game's own and those added to the cache. */
export let songRegistry: SongRegistry = new SongRegistry([], [], 'music', 'cache');
export let itemSpawns: ItemSpawn[] = [];
export let shopMap: { [key: string]: Shop };
export let xteaRegions: { [key: number]: XteaRegion };
export let newPlayerKit: NewPlayerKit = emptyKit();

export const musicRegionMap = new Map<number, number>();
/** Which jingle plays when: a level gained, a quest completed, a death. */
export let jingleEvents = JingleEvents.none();
/** What plays where: music areas, a region's floors, then regions. */
export let musicPlaces = new MusicPlaces(musicRegionMap, [], []);
export const widgets: { [key: string]: any } = require('../../../data/config/widgets.json');

export async function loadCoreConfigurations(): Promise<void> {
    xteaRegions = await loadXteaRegionFiles(dataPath('config', 'xteas'));
}

/**
 * Writes the registry when the loader assigned an id or the build recorded a version, and says so.
 */
export function saveNpcRegistryIfDirty(): void {
    if (npcRegistry?.dirty && !npcRegistry.shuffled) {
        npcRegistry.save(npcRegistryPath());
        logger.info(`Saved ${npcRegistryPath()}.`);
    }
}

/**
 * What the client is told of the NPC with this id (its cache block, as @runejs/filestore's NpcConfig gave it), or
 * null for an id no NPC has. The one place the server reads an NPC's definition: config, never the cache.
 */
export const npcDefinition = (id: number): NpcConfig | null => {
    const definition = npcDefinitions.get(id);
    return definition ? npcConfigFromDefinition(definition) : null;
};

export function saveItemRegistryIfDirty(): void {
    // The id shuffle test's registry is a permutation of the real one and is never written.
    if (itemRegistry?.dirty && !itemRegistry.shuffled) {
        itemRegistry.save(itemRegistryPath());
        logger.info(`Saved ${itemRegistryPath()}.`);
    }
}

export async function loadGameConfigurations(): Promise<void> {
    logger.info(`Loading server configurations...`);

    // The mods first: which load and in what order, or why the server refuses to start (docs/MODS.md#loading).
    // Remote mods (docs/MODS.md#remote-mods) are fetched at build time; here their checkouts are only found and
    // checked against the lock
    const modsDir = serverConfig?.modsDir || DEFAULT_MODS_DIR;
    const lock = readModsLock(serverConfig?.modsLockPath ?? DEFAULT_MODS_LOCK_PATH);
    const located = locateMods(
        parseModsConfig(serverConfig?.mods, lock.remote),
        modsDir,
        serverConfig?.modsCacheDir || DEFAULT_MODS_CACHE_DIR,
    );
    if (lock.problems.length || located.problems.length) {
        throw new ModError([...lock.problems, ...located.problems]);
    }
    for (const { namespace, why } of located.leftOut) {
        logger.warn(`The mod ${namespace} is left out: ${why}.`);
    }
    activeMods = loadMods(
        modsDir,
        located.enabled,
        { sequenceFormat: serverConfig?.sequenceFormat ?? '435' },
        (namespace, why) => logger.info(`The mod ${namespace} is left out: ${why}.`),
        located.dirs,
    );
    if (activeMods.length) {
        logger.info(`Mods, in load order: ${activeMods.map(mod => `${mod.namespace} ${mod.manifest.version}`).join(', ')}.`);
    }

    // Mods' raw cache files, numbered by the kinds' registries (docs/MODS.md#cache)
    kindRegistries = Object.fromEntries(
        (Object.keys(CACHE_KINDS) as CacheKind[]).map(kind => [
            kind,
            KindRegistry.load(kindRegistryPath(dataPath(), kind), kind, kindRegistryOptionsFromEnv()),
        ]),
    ) as Record<CacheKind, KindRegistry>;
    const modCacheFiles = activeMods
        .filter(mod => mod.manifest.includes.cache)
        .map(readModCacheFiles)
        .filter((files): files is ModCacheFiles => files !== null);
    modCacheGroups = numberModCacheFiles(modCacheFiles, kindRegistries);
    saveKindRegistriesIfDirty();
    soundNames = SoundNames.load(dataPath('config', 'registry', 'sound-names.json'));
    cacheRef = kindRefResolver(kindRegistries, { sounds: soundNames });

    // In CI the registry is read-only: an item without a committed id is an error there, not a new assignment.
    itemRegistry = ItemRegistry.load(itemRegistryPath(), registryOptionsFromEnv());
    settleLiveItemNumbers(itemRegistry);
    useItemRegistry(itemRegistry);
    const registered = itemRegistry.size;
    const { items, itemIds, itemPresets, itemGroups } = await loadItemConfigurations(
        dataPath('config', 'items'),
        itemRegistry,
        {},
        {},
        modSources(activeMods, 'items'),
        cacheRef,
    );
    if (itemRegistry.size !== registered) {
        logger.info(`Assigned ids to ${itemRegistry.size - registered} new items.`);
    }
    saveItemRegistryIfDirty();
    itemMap = items;
    committedItems = Object.values(items);
    itemGroupMap = itemGroups;
    itemIdMap = itemIds;
    itemPresetMap = itemPresets;
    itemFamilies = loadItemFamilies(dataPath('config', 'item-families.json'), itemMap);

    newPlayerKit = loadNewPlayerKit(dataPath('config', 'new-player.json'), {
        keyToId: key => (itemMap[key] ?? itemMap[`${key}:0`])?.gameId ?? null,
        idExists: id => itemIdMap[id] !== undefined,
        stackable: id => !!findItem(id)?.stackable,
        requirements: id => {
            const key = itemIdMap[id];
            return (key && findItem(key)?.equipmentData?.requirements?.skills) || {};
        },
    });

    npcRegistry = NpcRegistry.load(npcRegistryPath(), npcRegistryOptionsFromEnv());
    const { npcs, npcIds, npcPresets, definitions } = await loadNpcConfigurations(
        dataPath('config', 'npcs'),
        npcRegistry,
        modSources(activeMods, 'npcs'),
        cacheRef,
    );
    saveNpcRegistryIfDirty();
    npcMap = npcs;
    npcIdMap = npcIds;
    npcPresetMap = npcPresets;
    npcDefinitions = definitions;

    npcSpawns = await loadNpcSpawnConfigurations(dataPath('config', 'npc-spawns'));
    musicRegions = await loadMusicRegionConfigurations();
    musicRegions.forEach(song => song.regionIds.forEach(region => musicRegionMap.set(region, song.songId)));
    const jingles = JinglesFileSchema.parse(JSON.parse(readFileSync(dataPath('config', 'music', 'jingles.json'), 'utf8')));
    songRegistry = new SongRegistry(
        musicRegions,
        [...loadAddedSongs(dataPath('music')), ...modCacheGroups.songs],
        dataPath('music'),
        serverConfig?.cacheDir || 'cache',
        namedGameJingles(jingles),
    );
    jingleEvents = JingleEvents.load(jingles, key => songRegistry.find(key));
    itemSpawns = await loadItemSpawnConfigurations(dataPath('config', 'item-spawns'));

    shopMap = await loadShopConfigurations(dataPath('config', 'shops'));

    // The mods' spawns and shops, after the game's: each names only what it may see, and a shop is in its own namespace.
    const problems: string[] = [];
    for (const source of modSources(activeMods, 'npc-spawns')) {
        for (const spawn of await loadNpcSpawnConfigurations(source.dir)) {
            const problem = namedKeyProblem(source, spawn.npcKey, 'its NPC spawns');
            problem ? problems.push(problem) : npcSpawns.push(spawn);
        }
    }
    for (const source of modSources(activeMods, 'item-spawns')) {
        for (const spawn of await loadItemSpawnConfigurations(source.dir)) {
            const problem = namedKeyProblem(source, spawn.itemKey, 'its item spawns');
            problem ? problems.push(problem) : itemSpawns.push(spawn);
        }
    }
    for (const source of modSources(activeMods, 'shops')) {
        for (const [key, shop] of Object.entries(await loadShopConfigurations(source.dir))) {
            const shopProblems = [
                definedKeyProblem(source, key, 'its shops'),
                shopMap[key] ? `${source.namespace} defines the shop ${key}, which is already a shop` : null,
                ...shop.originalStock.map(stock => namedKeyProblem(source, stock.itemKey, `the shop ${key}'s stock`)),
            ].filter((problem): problem is string => problem !== null);
            shopProblems.length ? problems.push(...shopProblems) : (shopMap[key] = shop);
        }
    }
    // The mods' bindings of their music to the game's bosses, applied when the bosses load
    const overlays = loadBossOverlays(modSources(activeMods, 'bosses'), key => songRegistry.find(key));
    bossOverlays = overlays.overlays;
    problems.push(...overlays.problems);
    // Songs for a region's floors and for areas inside regions, the game's then the mods'
    const places = loadMusicPlaces(
        MusicPlacesFileSchema.parse(JSON.parse(readFileSync(dataPath('config', 'music', 'musicAreas.json'), 'utf8'))),
        modSources(activeMods, 'music-areas'),
        key => songRegistry.find(key),
        musicRegionMap,
    );
    musicPlaces = places.places;
    problems.push(...places.problems);
    if (problems.length) {
        throw new ModError(problems);
    }

    objectMap = {};
    objectRegistry = ObjectRegistry.load(objectRegistryPath(), objectRegistryOptionsFromEnv());
    const objects = await loadObjectConfigurations(
        dataPath('config', 'objects'),
        objectRegistry,
        modSources(activeMods, 'objects'),
        cacheRef,
    );
    saveObjectRegistryIfDirty();
    objectDefinitions = objects.definitions;
    objectIds = objects.ids;
    nativeObjectFiles = Js5Store.open(serverConfig?.cacheDir || 'cache').groupFiles(2, NATIVE_OBJECT_GROUP);

    // The mods' scenery spawns, naming objects by key now the objects have ids
    const sceneryProblems: string[] = [];
    modScenery = modScenerySpawns(modSources(activeMods, 'scenery-spawns'), objectId, namedKeyProblem, sceneryProblems);
    if (sceneryProblems.length) {
        throw new ModError(sceneryProblems);
    }
    const areaProblems: string[] = [];
    modMultiway = modMultiwayZones(modSources(activeMods, 'combat-areas'), areaProblems);
    if (areaProblems.length) {
        throw new ModError(areaProblems);
    }

    // The mods' map squares (docs/MODS.md#map-squares): owned by one mod each, a 435 one only by an override, their
    // objects renumbered now the objects have ids. The client is sent zero keys for them: they are not encrypted.
    const nativeSquares = new Set(
        [
            ...Js5Store.open(serverConfig?.cacheDir || 'cache')
                .referenceTable(MAP_INDEX)
                .groups.values(),
        ].map(group => group.nameHash),
    );
    const squareProblems = squareClaimProblems(
        modCacheFiles.map(files => ({ namespace: files.namespace, overrides: files.overrides, squares: [...files.squares.keys()] })),
        square => nativeSquares.has(nameHash(`m${square}`)),
    );
    if (squareProblems.length) {
        throw new ModError(squareProblems);
    }
    modCacheGroups.squares = new Map(
        modCacheFiles.flatMap(files => [...placeModSquares(files.namespace, files.squares, files.numbers.objects, key => objectIds[key])]),
    );
    for (const square of modCacheGroups.squares.keys()) {
        delete (xteaRegions as Record<string, XteaRegion>)[`l${square}`];
    }

    logger.info(
        `Loaded ${musicRegions.length} music regions, ${Object.keys(itemMap).length} items, ${itemSpawns.length} item spawns, ` +
            `${Object.keys(npcMap).length} npcs, ${npcSpawns.length} npc spawns, and ${Object.keys(shopMap).length} shops.`,
    );
}

/**
 * find all items in all select groups
 * @param groupKeys array of string of which to find items connected with
 * @return itemsKeys array of itemkeys in all select groups
 */
export const findItemTagsInGroups = (groupKeys: string[]): string[] => {
    return Object.keys(
        groupKeys.reduce<Record<string, boolean>>((all, groupKey) => {
            const items = itemGroupMap[groupKey] || {};
            return { ...all, ...items };
        }, {}),
    );
};

/**
 * find all items which are shared by all the groups, and discard items not in all groups
 * @param groupKeys groups keys which to find items shared by
 * @return itemKeys of items shared by all groups
 */
export const findItemTagsInGroupFilter = (groupKeys: string[]): string[] => {
    if (!groupKeys || groupKeys.length === 0) {
        return [];
    }
    let collection: Record<string, boolean> | undefined = undefined;
    groupKeys.forEach(groupKey => {
        if (!collection) {
            collection = { ...(itemGroupMap[groupKey] || {}) };
            return;
        }
        const current = itemGroupMap[groupKey] || {};

        Object.keys(collection).forEach(existingItemKey => {
            if (!(existingItemKey in current) && collection) {
                delete collection[existingItemKey];
            }
        });
    });

    return Object.keys(collection || {});
};

export const findItem = (itemKey: number | string): ItemDetails | null => {
    // Item 0 is an item, the dwarf remains; no key at all is none
    if (itemKey === '' || itemKey === undefined || itemKey === null) {
        return null;
    }
    if (typeof itemKey === 'number' && !itemIdMap[itemKey]) {
        logger.warn(`Item ${itemKey} is not yet registered on the server.`);
        return null;
    }
    return resolveItem(itemKey, { items: itemMap, itemIds: itemIdMap });
};

export const findNpc = (inputKey: number | string): NpcDetails => {
    if (!inputKey) {
        throw new Error('No NPC was provided to findNpc.');
    }

    // Pathway for finding an NPC by its game id
    if (typeof inputKey === 'number') {
        const gameId = inputKey;
        const npcKey = npcIdMap[gameId];

        if (!npcKey) {
            logger.warn(`NPC ${gameId} is not an NPC the configs define.`);
            throw new Error(`NPC ${gameId} is not an NPC the configs define.`);
        }
    }

    // A game id resolves to its key; a key is looked up as it is, then as its first variation
    const key = typeof inputKey === 'number' ? npcIdMap[inputKey] : inputKey;
    const npc = npcMap[key] ?? npcMap[`${key}:0`];

    if (!npc) {
        logger.warn(`NPC ${inputKey} is not yet configured on the server and a matching cache NPC was not provided.`);
        throw new Error(`NPC ${inputKey} is not yet configured on the server and a matching cache NPC was not provided.`);
    }

    // Presets were resolved when the configs were loaded (`resolveNpcExtends`)
    return npc;
};

/**
 * What the client is told of the object with this id (as @runejs/filestore's ObjectConfig gave it), or null for an id
 * no object has: a configured object's (a mod's, by its key), else the 435 cache's. The one place the server reads an
 * object's definition.
 */
export const findObject = (objectId: number): ObjectConfig | null => {
    if (!objectMap[objectId]) {
        const native = nativeObjectFiles.get(objectId);
        const definition = objectDefinitions.get(objectId) ?? (native ? decodeObjectFile(objectId, native) : null);
        if (!definition) {
            return null;
        }
        objectMap[objectId] = objectConfigFromDefinition(definition);
    }
    return objectMap[objectId];
};

/**
 * A sound effect's id as code plays it: a number is an id already (the 435's, or one a config's key resolved to), a key
 * a mod's (`gwd:godwars_bandos_avatar_death`) or the 435's by name (`rs:sound/iron_door_open`) or number (`rs:sound/71`). Throws, saying why, for a key that
 * names no sound. Configs are checked as they load (cache-refs), where a number may only be the 435's.
 */
export const soundId = (sound: CacheRef, where: string = 'A sound'): number => (typeof sound === 'number' ? sound : cacheRef('sounds', sound, where));

/** The id of an object content defines, by key; a 435 object is named by number (`rs:object/<id>`). */
export const objectId = (key: string): number | undefined =>
    key.startsWith(NATIVE_OBJECT_PREFIX) ? Number(key.slice(NATIVE_OBJECT_PREFIX.length)) : objectIds[key];

export const findShop = (shopKey: string): Shop | null => {
    if (!shopKey) {
        return null;
    }

    return shopMap[shopKey] || null;
};

export const findQuest = (questId: string): Quest | null => {
    const questKey = Object.keys(questMap).find(quest => quest.toLocaleLowerCase() === questId.toLocaleLowerCase());

    return questKey ? questMap[questKey] : null;
};

export const findMusicTrack = (trackId: number): MusicTrack | null => {
    return musicRegions.find(track => track.songId === trackId) || null;
};

export const findSong = (key: string): Song | null => songRegistry.find(key);

/** Every song and jingle the server knows by key. */
export const allSongs = (): Song[] => songRegistry.songs();

export const findMusicTrackByButtonId = (buttonId: number): MusicTrack | null => {
    return musicRegions.find(track => track.musicTabButtonId === buttonId) || null;
};

/** The song that plays on a tile: its music area's, its region's floor's or its region's. */
export const findSongIdAt = (position: Position): number | null => musicPlaces.songIdAt(position);

/** A song by id: the game's, or one added to the cache. */
export const findSongById = (id: number): Song | null =>
    songRegistry.songs().find(song => song.archive === 'song' && song.id === id) ?? null;
