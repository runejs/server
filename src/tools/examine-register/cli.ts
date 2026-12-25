import { readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { itemMap, npcSpawns } from '@engine/config/config-handler';
import { dataPath } from '@engine/config/data-dir';
import { type NpcSpawn, loadNpcSpawnConfigurations } from '@engine/config/npc-spawn-config';
import { activateGameWorld } from '@engine/world';
import { ManualTickDriver } from '@engine/world/tick-driver';
import { logger } from '@runejs/common';
import { loadServerConfiguration } from '@server/game/game-server';
import { keepOutOfTheCatalogue } from '../dead-clicks/answers';
import { objectOptions } from '../dead-clicks/dead';
import { loadWholeMap, objectsOn } from '../dead-clicks/map';
import { Places, TIERS, type Tile } from '../dead-clicks/places';
import { MADE_BY, itemSources } from '../dead-clicks/report';
import { Reach, landings } from '../dead-clicks/walk';
import { walk } from '../npc-combat-import';
import { type Examined, examinedItem, examinedNpcs, examinedObject, objectForms } from './examined';
import { type Met, reportOf, tsvOf } from './report';
import { Texts377 } from './texts-377';

/**
 * `npm run examine:register -- --source <Lost City 377's content> [--spawns <npc-spawns folder>]... [--report <file.md>]
 * [--tsv <file.tsv>]`, after `npm run build`: every object on the map, spawned NPC and item whose examine is missing, a
 * placeholder, or not what Jagex's cache of May 2006 says, with where players meet it. What people write under the report's
 * notes line is kept.
 */

const values = (name: string): string[] =>
    process.argv.flatMap((arg, i) => (arg === name && process.argv[i + 1] ? [process.argv[i + 1]] : []));

const main = async (): Promise<void> => {
    const [source] = values('--source');
    if (!source) {
        throw new Error("Name Lost City 377's content folder (maps/, pack/, scripts/) with --source.");
    }
    if ((await loadServerConfiguration()) === null) {
        throw new Error('No usable server config.');
    }
    const spawns: NpcSpawn[] = [...npcSpawns];
    for (const folder of values('--spawns')) {
        spawns.push(...(await loadNpcSpawnConfigurations(resolve(folder))));
    }
    // The world with its plugins and its map, and nobody in it
    npcSpawns.length = 0;
    const world = await activateGameWorld(new ManualTickDriver());
    logger.pinoLogger.level = 'silent';
    keepOutOfTheCatalogue();
    loadWholeMap(world);
    const objects = objectsOn(world);
    const optionsOf = objectOptions();
    const reach = new Reach(
        world,
        objects.map(placed => ({
            placed,
            answered: optionsOf(placed.object, placed.at)
                .filter(({ answer }) => answer !== 'never')
                .map(({ option }) => option),
        })),
        landings(join('src', 'plugins'), dataPath('config')),
    );

    const places = new Places(join(source, 'maps'));
    const texts377 = new Texts377(source);
    const all = new Map<string, Met>();
    const meet = (thing: Examined, at?: { tile: Tile; reached: boolean }, sources: string[] = []): void => {
        const key = `${thing.kind}|${thing.id}`;
        const met = all.get(key) ?? {
            ...thing,
            ...{ placed: 0, reached: 0, tier: 'members' as const, place: '', sources },
            text377: texts377.of(thing.kind, thing.id, thing.name),
        };
        all.set(key, met);
        if (!at) {
            return;
        }
        met.placed++;
        const tier = places.tierOf(at.tile);
        // The place named is the busiest reached one, or any while none is
        const better = at.reached ? !met.reached || TIERS.indexOf(tier) < TIERS.indexOf(met.tier) : !met.place;
        if (better) {
            met.tier = tier;
            met.place = `${places.nameOf(at.tile)} (${at.tile.x},${at.tile.y}${at.tile.level ? `,${at.tile.level}` : ''})`;
        }
        met.reached += at.reached ? 1 : 0;
    };

    const { examine } = world;
    for (const placed of objects) {
        const forms = objectForms(placed.object.objectId);
        if (forms.length) {
            const at = { tile: placed.at, reached: reach.reaches(placed) };
            forms.forEach(form => meet(examinedObject(form, examine), at));
        }
    }
    const seen = new Set<string>();
    for (const { npcKey, spawnPosition: tile } of spawns) {
        const spawn = `${npcKey}@${tile.x},${tile.y},${tile.level}`;
        if (seen.has(spawn)) {
            continue;
        }
        seen.add(spawn);
        const near = [-1, 0, 1].some(dx => [-1, 0, 1].some(dy => reach.has({ x: tile.x + dx, y: tile.y + dy, level: tile.level })));
        examinedNpcs(npcKey, examine).forEach(npc => meet(npc, { tile, reached: near }));
    }
    const sourcesOf = itemSources({
        shop: walk(dataPath('config', 'shops'), '.json'),
        drop: walk(dataPath('config', 'npcs'), '.json'),
        ground: walk(dataPath('config', 'item-spawns'), '.json'),
        content: walk(join('src', 'plugins'), '.ts').filter(file => !file.endsWith('.test.ts')),
        made: MADE_BY.map(skill => join('data', 'config', `${skill}.json`)),
    });
    Object.keys(itemMap)
        .filter(key => itemMap[key].name)
        .forEach(key => meet(examinedItem(key, examine), undefined, sourcesOf(key)));

    const report = reportOf([...all.values()]);
    const [reportFile] = values('--report');
    const [tsvFile] = values('--tsv');
    if (reportFile) {
        let kept = '';
        try {
            kept = readFileSync(resolve(reportFile), 'utf8').split('<!-- notes -->')[1] ?? '';
        } catch {}
        writeFileSync(resolve(reportFile), `${report}\n<!-- notes -->${kept || '\n'}`);
    }
    if (tsvFile) {
        writeFileSync(resolve(tsvFile), tsvOf([...all.values()]));
    }
    console.log(report.split('\n## How to read it')[0]);
    process.exit(0);
};

main().catch(error => {
    console.error(error);
    process.exit(1);
});
