import { readFileSync } from 'fs';
import { activeMods, npcSpawns } from '@engine/config/config-handler';
import { dataPath } from '@engine/config/data-dir';
import type { NpcSpawn } from '@engine/config/npc-spawn-config';
import { modSources } from '@engine/mods/content';
import { ExamineCache } from '@engine/world/config/examine-data';
import { walk } from '../npc-combat-import';
import { type Monster, isAttackable, monsterOf } from './monsters';
import { Origins } from './origins';

const DEFAULT_CONFIG = 'npcs';

/** Reads monsters by key from the loaded config, with whose word each value is from its files, the mods' included. */
export const monsterReader = (): ((key: string) => Monster | null) => {
    const folders = [dataPath('config', DEFAULT_CONFIG), ...modSources(activeMods, DEFAULT_CONFIG).map(({ dir }) => dir)];
    const origins = new Origins(folders.flatMap(folder => walk(folder, '.json')).map(file => JSON.parse(readFileSync(file, 'utf8'))));
    const examines = new ExamineCache();
    return key => {
        const monster = monsterOf(key, origins, null);
        return monster && monsterOf(key, origins, examines.getNpc(monster.id));
    };
};

/** The attackable NPCs a spawn list places, a tile's twice-listed ones once. */
export const attackable = (spawns: readonly NpcSpawn[] = npcSpawns): NpcSpawn[] => {
    const offers = new Map<string, boolean>();
    return spawns.filter(({ npcKey }) => {
        if (!offers.has(npcKey)) {
            offers.set(npcKey, isAttackable(npcKey));
        }
        return offers.get(npcKey);
    });
};
