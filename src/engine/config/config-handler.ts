import { readFileSync } from 'fs';
import 'json5/lib/register';
import type { ItemPresetConfiguration } from '@engine/config/item-config';
import { type ItemDetails, loadItemConfigurations, resolveItem } from '@engine/config/item-config';
import { dataPath } from '@engine/config/data-dir';
import { DynamicItemLedger, DynamicItems, ProvisionalItemIds } from '@engine/config/dynamic-items';
import type { Item } from '@engine/world/items/item';
import { ItemFamilies, loadItemFamilies } from '@engine/world/items/item-families';
import { ItemEdits } from '@engine/config/item-edits';
import { type EquipmentLimits, computeEquipmentLimits } from '@engine/config/equipment-limits';
import { Js5Store } from '@engine/cache/js5';
import { useItemRegistry } from '@engine/config/item-keys';
import { ItemRegistry, registryOptionsFromEnv } from '@engine/config/item-registry';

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
import type { ObjectConfig, XteaRegion } from '@runejs/filestore';
import { loadXteaRegionFiles } from '@runejs/filestore';
import { filestore, serverConfig } from '@server/game/game-server';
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
            DynamicItemLedger.load(path),
            new ProvisionalItemIds(),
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

/** What the game's own items allow, for judging a quest item's stats; computed once per load of the item configs. */
const equipmentLimits = (): EquipmentLimits => {
    if (limitsFor?.items !== itemMap) {
        const staticItems = Object.values(itemMap).filter(item => !dynamicItems?.isDeclared(item.key));
        const styleTables = JSON.parse(readFileSync(dataPath('config', 'combat-styles.json'), 'utf8'));
        const sequences =
            Js5Store.open(serverConfig?.cacheDir || 'cache')
                .referenceTable(2)
                .groups.get(SEQUENCE_GROUP)?.children.length ?? 0;
        limitsFor = { items: itemMap, limits: computeEquipmentLimits(staticItems, styleTables, sequences) };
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
    idOf: (key: string): number | undefined => itemMap[key]?.gameId,
    keyOf: (id: number): string | undefined => itemIdMap[id],
    settle: (item: Item): Item => itemFamilies.settle(item),
};

/** Items whose look follows their data (Barrows pieces and their stages): `data/config/item-families.json`. */
export let itemFamilies = new ItemFamilies();

/** Live edits to static items, once something has opened their file with `useItemEdits`. */
export let itemEdits: ItemEdits | null = null;
const itemChangeListeners: ((item: ItemDetails) => void)[] = [];

/** Hears of every static item that changed while the game runs (a live edit, or the files read again). */
export const onItemChanged = (listener: (item: ItemDetails) => void): void => {
    itemChangeListeners.push(listener);
};

/** Opens the live edits kept at `path` and lays them over the items. */
export const useItemEdits = async (path: string): Promise<string[]> => {
    itemEdits = ItemEdits.load(path);
    return reloadItems();
};

/**
 * Reads the item configs again, with the live edits laid over them, and puts every item that came out different in
 * place of the one held, telling the listeners. Ids do not move: a key the registry does not know (a new item) is
 * refused, as it needs an id and a cache build.
 */
export const reloadItems = async (): Promise<string[]> => {
    const registry = new ItemRegistry(itemRegistry.toJSON(), { readonly: true });
    let items: Record<string, ItemDetails>;
    try {
        ({ items } = await loadItemConfigurations(dataPath('config', 'items'), registry, itemEdits?.all() ?? {}));
    } catch (error) {
        throw new Error(`The items could not be read again: ${(error as Error).message}`);
    }
    const families = loadItemFamilies(dataPath('config', 'item-families.json'), items);
    const changed = Object.keys(items).filter(key => itemMap[key] && JSON.stringify(itemMap[key]) !== JSON.stringify(items[key]));
    for (const key of changed) {
        itemMap[key] = items[key];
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

let modelCount: number | null = null;

/** How many models the cache has: ids below it exist. */
export const cacheModelCount = (): number => {
    modelCount ??= Js5Store.open(serverConfig?.cacheDir || 'cache').referenceTable(MODEL_INDEX).groups.size;
    return modelCount;
};
/** The cache's model index. */
const MODEL_INDEX = 7;
export let itemRegistry: ItemRegistry;

const itemRegistryPath = (): string => dataPath('config', 'item-registry.json');
export let objectMap: { [key: number]: ObjectConfig };
export let itemPresetMap: ItemPresetConfiguration;
export let npcMap: { [key: string]: NpcDetails };
export let npcIdMap: { [key: number]: string };
export let npcPresetMap: NpcPresetConfiguration;
export let npcSpawns: NpcSpawn[] = [];
export let musicRegions: MusicTrack[] = [];
export let itemSpawns: ItemSpawn[] = [];
export let shopMap: { [key: string]: Shop };
export let xteaRegions: { [key: number]: XteaRegion };
export let newPlayerKit: NewPlayerKit = emptyKit();

export const musicRegionMap = new Map<number, number>();
export const widgets: { [key: string]: any } = require('../../../data/config/widgets.json');

export async function loadCoreConfigurations(): Promise<void> {
    xteaRegions = await loadXteaRegionFiles(dataPath('config', 'xteas'));
}

/**
 * Writes the registry when the loader assigned an id or the build recorded a version, and says so.
 */
export function saveItemRegistryIfDirty(): void {
    // The id shuffle test's registry is a permutation of the real one and is never written.
    if (itemRegistry?.dirty && !itemRegistry.shuffled) {
        itemRegistry.save(itemRegistryPath());
        logger.info(`Saved ${itemRegistryPath()}.`);
    }
}

export async function loadGameConfigurations(): Promise<void> {
    logger.info(`Loading server configurations...`);

    // In CI the registry is read-only: an item without a committed id is an error there, not a new assignment.
    itemRegistry = ItemRegistry.load(itemRegistryPath(), registryOptionsFromEnv());
    useItemRegistry(itemRegistry);
    const registered = itemRegistry.size;
    const { items, itemIds, itemPresets, itemGroups } = await loadItemConfigurations(dataPath('config', 'items'), itemRegistry);
    if (itemRegistry.size !== registered) {
        logger.info(`Assigned ids to ${itemRegistry.size - registered} new items.`);
    }
    saveItemRegistryIfDirty();
    itemMap = items;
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

    const { npcs, npcIds, npcPresets } = await loadNpcConfigurations(dataPath('config', 'npcs'));
    npcMap = npcs;
    npcIdMap = npcIds;
    npcPresetMap = npcPresets;

    npcSpawns = await loadNpcSpawnConfigurations(dataPath('config', 'npc-spawns'));
    musicRegions = await loadMusicRegionConfigurations();
    musicRegions.forEach(song => song.regionIds.forEach(region => musicRegionMap.set(region, song.songId)));
    itemSpawns = await loadItemSpawnConfigurations(dataPath('config', 'item-spawns'));

    shopMap = await loadShopConfigurations(dataPath('config', 'shops'));

    objectMap = {};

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
    if (!itemKey) {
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

        // If we can't find a config in the project for this NPC - we fallback
        // to the cache which is the basic info loaded by `fileserver`.
        if (!npcKey) {
            const cacheNpc = filestore.configStore.npcStore.getNpc(gameId);
            if (cacheNpc) {
                return cacheNpc;
            } else {
                logger.warn(`NPC ${gameId} is not yet configured on the server and a matching cache NPC was not found.`);
                throw new Error(`NPC ${gameId} is not yet configured on the server and a matching cache NPC was not found.`);
            }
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

export const findObject = (objectId: number): ObjectConfig | null => {
    if (!objectMap[objectId]) {
        const object = filestore.objectStore.getObject(objectId);
        if (!object) {
            return null;
        }

        objectMap[objectId] = object;
        return object;
    } else {
        return objectMap[objectId];
    }
};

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

export const findMusicTrackByButtonId = (buttonId: number): MusicTrack | null => {
    return musicRegions.find(track => track.musicTabButtonId === buttonId) || null;
};

export const findSongIdByRegionId = (regionId: number): number | null => {
    return musicRegionMap.get(regionId) || null;
};
