import { readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { findNpc, npcSpawns } from '@engine/config/config-handler';
import { dataPath } from '@engine/config/data-dir';
import { type NpcSpawn, loadNpcSpawnConfigurations } from '@engine/config/npc-spawn-config';
import { logger } from '@runejs/common';
import { loadServerConfiguration } from '@server/game/game-server';
import { Places, TIERS } from '../dead-clicks/places';
import { type Placed, reportOf, tsvOf } from './report';
import { Monsters377 } from './source-377';
import { attackable, monsterReader } from './spawned';

/**
 * `npm run monsters:hollow -- --source <Lost City 377's content> [--name <this checkout's>] [--spawns <name>=<npc-spawns folder>]...
 * [--report <file.md>] [--tsv <file.tsv>]`, after `npm run build`: every spawned NPC that offers Attack, by its 435 id, and what
 * it lacks of stats, speed, max hit, animations, sounds, drops, respawn time and examine; whose word each value it has is; and
 * what Lost City has where we have nothing. What people write under the report's notes line is kept.
 */

const values = (name: string): string[] =>
    process.argv.flatMap((arg, i) => (arg === name && process.argv[i + 1] ? [process.argv[i + 1]] : []));

const REMAINS = /bones|ashes/;
/** The bones or ashes a drop table always leaves. */
const remainsOf = (key: string): string[] =>
    (findNpc(key).dropTable ?? [])
        .filter(({ frequency, itemKey }) => frequency === 'always' && REMAINS.test(itemKey ?? ''))
        .map(({ itemKey }) => itemKey!);

const main = async (): Promise<void> => {
    const [source] = values('--source');
    if (!source) {
        throw new Error("Name Lost City 377's content folder (maps/, pack/, scripts/) with --source.");
    }
    if ((await loadServerConfiguration()) === null) {
        throw new Error('No usable server config.');
    }
    logger.pinoLogger.level = 'silent';
    const lists: { name: string; spawns: NpcSpawn[] }[] = [{ name: values('--name')[0] ?? 'this checkout', spawns: npcSpawns }];
    for (const named of values('--spawns')) {
        const [name, folder] = named.split('=');
        lists.push({ name, spawns: await loadNpcSpawnConfigurations(resolve(folder)) });
    }

    const { names } = JSON.parse(readFileSync(dataPath('config', 'registry', 'sound-names.json'), 'utf8'));
    const monsters377 = new Monsters377(source, new Map(Object.entries<number>(names)));
    const places = new Places(join(source, 'maps'));
    const read = monsterReader();
    const placed = new Map<string, Placed & { tiles: Set<string> }>();
    lists.forEach(({ spawns }, list) => {
        for (const { npcKey, spawnPosition } of attackable(spawns)) {
            const at = { x: spawnPosition.x, y: spawnPosition.y, level: spawnPosition.level };
            const entry = placed.get(npcKey) ?? {
                monster: read(npcKey)!,
                counts: lists.map(() => 0),
                tier: places.tierOf(at),
                places: new Map(),
                remains: remainsOf(npcKey),
                tiles: new Set<string>(),
            };
            placed.set(npcKey, entry);
            entry.counts[list]++;
            // A spawn several lists have is one place for it
            const tile = `${at.x},${at.y},${at.level}`;
            if (entry.tiles.has(tile)) {
                continue;
            }
            entry.tiles.add(tile);
            const tier = places.tierOf(at);
            if (TIERS.indexOf(tier) < TIERS.indexOf(entry.tier)) {
                entry.tier = tier;
            }
            const name = places.nameOf(at);
            const place = entry.places.get(name) ?? { count: 0, at };
            place.count++;
            entry.places.set(name, place);
        }
    });

    const all = [...placed.values()];
    const listNames = lists.map(({ name }) => name);
    const report = reportOf(all, monsters377, listNames);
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
        writeFileSync(resolve(tsvFile), tsvOf(all, monsters377, listNames));
    }
    console.log(report.split('\n## 1.')[0]);
    process.exit(0);
};

main().catch(error => {
    console.error(error);
    process.exit(1);
});
