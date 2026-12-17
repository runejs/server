import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';
import { JSON_SCHEMA, load } from 'js-yaml';
import { dataPath } from '@engine/config/data-dir';

export function parseScenerySpawns(): LandscapeObject[] {
    try {
        logger.info('Parsing scenery spawns...');

        const scenerySpawns = load(readFileSync(dataPath('config', 'scenery-spawns.yaml'), 'utf8'), {
            schema: JSON_SCHEMA,
        }) as LandscapeObject[];

        if (!scenerySpawns || scenerySpawns.length === 0) {
            throw new Error('Unable to read scenery spawns.');
        }

        logger.info(`${scenerySpawns.length} scenery spawns found.`);

        return scenerySpawns;
    } catch (error) {
        logger.error('Error parsing scenery spawns: ' + error);
        return [];
    }
}

/** A mod's scenery spawn (its config/scenery-spawns/*.json): the object by key, `rs:object/<n>` for a 435 one. */
export interface ModScenerySpawn {
    object: string;
    x: number;
    y: number;
    level?: number;
    /** The location type: 10 for an ordinary object, 22 for floor decoration, 0 to 9 for walls. */
    type?: number;
    orientation?: number;
}

/**
 * Every mod's scenery spawns, in load order, as the world places them: each names an object the mod can see, by key,
 * resolved through `objectId`; a reason per spawn that cannot be is pushed to `problems`.
 */
export const modScenerySpawns = (
    sources: { namespace: string; dir: string; visible: Set<string> }[],
    objectId: (key: string) => number | undefined,
    named: (source: { namespace: string; dir: string; visible: Set<string> }, key: string, where: string) => string | null,
    problems: string[],
): LandscapeObject[] => {
    const spawns: LandscapeObject[] = [];
    for (const source of sources) {
        for (const file of readdirSync(source.dir)
            .filter(name => name.endsWith('.json'))
            .sort()) {
            for (const spawn of JSON.parse(readFileSync(join(source.dir, file), 'utf8')) as ModScenerySpawn[]) {
                const where = `${source.namespace}'s scenery spawns (${file})`;
                const problem = named(source, spawn.object, where);
                const id = problem ? undefined : objectId(spawn.object);
                if (problem || id === undefined) {
                    problems.push(problem ?? `${where} spawn ${spawn.object}, which is no object`);
                    continue;
                }
                spawns.push({
                    objectId: id,
                    x: spawn.x,
                    y: spawn.y,
                    level: spawn.level ?? 0,
                    type: spawn.type ?? 10,
                    orientation: spawn.orientation ?? 0,
                });
            }
        }
    }
    return spawns;
};
