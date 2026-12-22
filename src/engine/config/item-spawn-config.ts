import { readFileSync } from 'fs';
import { relative, sep } from 'path';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';
import { getFiles } from '@runejs/common/fs';

export interface ItemSpawnConfiguration {
    item: string;
    amount?: number;
    spawn_x: number;
    spawn_y: number;
    spawn_level?: number;
    instance?: 'global' | 'player';
    respawn?: number;
    metadata?: { [key: string]: unknown };
}

export class ItemSpawn {
    public itemKey: string;
    public amount: number = 1;
    public spawnPosition: Position;
    public instance: 'global' | 'player' = 'global';
    public respawn: number = 30;
    public metadata: { [key: string]: unknown } = {};
    /** The file under data/config/item-spawns it came from, `/`-separated (`imported/m50_50.json`). */
    public source?: string;

    public constructor(itemKey: string, position: Position) {
        this.itemKey = itemKey;
        this.spawnPosition = position;
    }
}

export function translateItemSpawnConfig(config: ItemSpawnConfiguration): ItemSpawn {
    const spawn = new ItemSpawn(config.item, new Position(config.spawn_x, config.spawn_y, config.spawn_level || 0));
    if (config.amount !== undefined) {
        spawn.amount = config.amount;
    }
    if (config.instance !== undefined) {
        spawn.instance = config.instance;
    }
    if (config.respawn !== undefined) {
        spawn.respawn = config.respawn;
    }
    if (config.metadata !== undefined) {
        spawn.metadata = config.metadata;
    }

    return spawn;
}

export async function loadItemSpawnConfigurations(path: string): Promise<ItemSpawn[]> {
    const itemSpawns: ItemSpawn[] = [];

    for await (const file of getFiles(path)) {
        if (!file.endsWith('.json')) {
            continue;
        }
        let spawns: ItemSpawnConfiguration[];
        try {
            spawns = JSON.parse(readFileSync(file, 'utf8'));
        } catch (error) {
            logger.error(`Error loading configuration file at ${file}:`, error);
            continue;
        }
        const source = relative(path, file).split(sep).join('/');
        for (const config of spawns ?? []) {
            const spawn = translateItemSpawnConfig(config);
            spawn.source = source;
            itemSpawns.push(spawn);
        }
    }

    return itemSpawns;
}
