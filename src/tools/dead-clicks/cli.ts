import { readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { itemMap, npcSpawns } from '@engine/config/config-handler';
import { dataPath } from '@engine/config/data-dir';
import { type NpcSpawn, loadNpcSpawnConfigurations } from '@engine/config/npc-spawn-config';
import { activateGameWorld } from '@engine/world';
import { Position } from '@engine/world/position';
import { ManualTickDriver } from '@engine/world/tick-driver';
import { logger } from '@runejs/common';
import { filestore, loadServerConfiguration } from '@server/game/game-server';
import { walk } from '../npc-combat-import';
import { type Answer, keepOutOfTheCatalogue } from './answers';
import { type Option, itemOptions, npcOptions, objectOptions } from './dead';
import { KNOWN_DEAD, type KnownDead, listOf, written } from './known';
import { Places } from './places';
import { type DeadClick, groupClicks, groupLaterForms } from './register';
import { type DeadItem, itemSources, reportOf, tsvOf } from './report';
import { Scripts377 } from './scripts-377';
import { type PlacedObject, Reach, landings } from './walk';

/**
 * `npm run clicks:dead -- --source <Lost City 377's content> [--name <this checkout's>] [--spawns <name>=<npc-spawns folder>]... [--report <file.md>]
 * [--tsv <file.tsv>] [--config <dir>]`: the register of dead clicks. Every object the 435 map places, every NPC the
 * server spawns and every item, with each option the cache gives it that no hook answers: the player gets "Nothing
 * interesting happens." Content is matched by the engine's own pipes (answers.ts), not by a list of ids.
 *
 * Each click is placed (F2P or members' ground, the nearest map label), said to be within a player's reach or not
 * (walk.ts), and looked up in the source's scripts (scripts-377.ts), for whoever builds what is missing.
 *
 * --tsv lists each placed one that players reach, a line each, tile by tile.
 *
 * --trim-known takes what is answered by now out of known-dead.json, the list dead-clicks.test.ts lets pass; run it after
 * a merge that fixed some. --rewrite-known writes the list anew, longer if need be: only for ground or NPCs that are new.
 *
 * What it cannot see: a hook that answers and then does nothing, or says so itself; objects content puts in the
 * world; map squares whose scenery the cache's keys do not open (counted in the report).
 */

/** The whole world of map squares, far past the 435's last one. */
const SQUARES = { x: 128, y: 256 };

const values = (name: string): string[] =>
    process.argv.flatMap((arg, i) => (arg === name && process.argv[i + 1] ? [process.argv[i + 1]] : []));

const main = async (): Promise<void> => {
    const [source] = values('--source');
    if (!source) {
        throw new Error("Name Lost City 377's content folder (maps/, pack/, scripts/) with --source.");
    }
    if ((await loadServerConfiguration(values('--config')[0])) === null) {
        throw new Error('No usable server config.');
    }
    const lists: { name: string; spawns: NpcSpawn[] }[] = [{ name: values('--name')[0] ?? 'this checkout', spawns: [...npcSpawns] }];
    for (const named of values('--spawns')) {
        const [name, folder] = named.split('=');
        lists.push({ name, spawns: await loadNpcSpawnConfigurations(resolve(folder)) });
    }

    // The world with its plugins and its map, and nobody in it
    npcSpawns.length = 0;
    const world = await activateGameWorld(new ManualTickDriver());
    logger.pinoLogger.level = 'silent';
    keepOutOfTheCatalogue();
    const { chunkManager } = world;
    const hasMap = (x: number, y: number): boolean => {
        try {
            return filestore.regionStore.getMapFile(x, y) !== null;
        } catch {
            return false;
        }
    };
    let unread = 0;
    for (let x = 0; x < SQUARES.x; x++) {
        for (let y = 0; y < SQUARES.y; y++) {
            chunkManager.registerMapRegion(x, y);
            unread += !chunkManager.regionMap.has(`${x},${y}`) && hasMap(x, y) ? 1 : 0;
        }
    }

    const places = new Places(join(source, 'maps'));
    const scripts = new Scripts377(source);

    const placed: { placed: PlacedObject; answered: string[] }[] = [];
    const dead: (Option & { placed: PlacedObject; answer: Exclude<Answer, 'always'> })[] = [];
    const optionsOf = objectOptions();
    for (const { objects, mapFile } of chunkManager.regionMap.values()) {
        for (const object of objects) {
            const bridged = (mapFile.tileSettings[1][object.x & 63][object.y & 63] & 0x2) === 2;
            const each: PlacedObject = { object, at: { x: object.x, y: object.y, level: object.level - (bridged ? 1 : 0) } };
            const options = optionsOf(object, each.at);
            for (const option of options) {
                if (option.answer !== 'always') {
                    dead.push({ ...option, answer: option.answer, placed: each });
                }
            }
            placed.push({ placed: each, answered: options.filter(option => option.answer !== 'never').map(option => option.option) });
        }
    }

    const reach = new Reach(world, placed, landings(join('src', 'plugins'), dataPath('config')));
    const clicks: DeadClick[] = dead.map(({ placed: each, name, option, index, answer, later }) => ({
        kind: 'object',
        id: each.object.objectId,
        base: each.object.objectId,
        name,
        option,
        answer,
        later,
        at: each.at,
        tier: places.tierOf(each.at),
        place: places.nameOf(each.at),
        reached: reach.reaches(each),
        scripted: scripts.has('loc', each.object.objectId, index + 1),
    }));

    // NPCs: a spawn that several lists have is one NPC
    const spawned = new Map<string, { key: string; at: Position; lists: string[] }>();
    for (const { name, spawns } of lists) {
        for (const { npcKey, spawnPosition: at } of spawns) {
            const id = `${npcKey}@${at.x},${at.y},${at.level}`;
            const entry = spawned.get(id) ?? { key: npcKey, at, lists: [] };
            if (!entry.lists.includes(name)) {
                entry.lists.push(name);
            }
            spawned.set(id, entry);
        }
    }
    const npcs = new Map([...new Set([...spawned.values()].map(({ key }) => key))].map(key => [key, npcOptions(key)]));
    for (const { key, at, lists: on } of spawned.values()) {
        for (const { option, index, answer, name, later, npc, shown } of npcs.get(key)!) {
            if (answer === 'always') {
                continue;
            }
            clicks.push({
                kind: 'npc',
                id: shown.gameId,
                base: npc.gameId,
                key: shown.key,
                name,
                option,
                answer,
                later,
                at: { x: at.x, y: at.y, level: at.level },
                tier: places.tierOf(at),
                place: places.nameOf(at),
                reached: [-1, 0, 1].some(dx => [-1, 0, 1].some(dy => reach.has({ x: at.x + dx, y: at.y + dy, level: at.level }))),
                scripted: scripts.has('npc', shown.gameId, index + 1),
                lists: on,
            });
        }
    }

    const sources = itemSources({
        shop: walk(dataPath('config', 'shops'), '.json'),
        drop: walk(dataPath('config', 'npcs'), '.json'),
        ground: walk(dataPath('config', 'item-spawns'), '.json'),
        content: walk(join('src', 'plugins'), '.ts').filter(file => !file.endsWith('.test.ts')),
    });
    const items: DeadItem[] = itemOptions().flatMap(({ id, key, name, option, index, answer }) =>
        answer === 'always'
            ? []
            : [
                  {
                      id,
                      key,
                      name,
                      option,
                      answer,
                      members: itemMap[key].members,
                      sources: sources(key),
                      scripted: scripts.has('obj', id, index + 1),
                  },
              ],
    );

    if (process.argv.includes('--trim-known') || process.argv.includes('--rewrite-known')) {
        const all = [
            ...dead
                .filter(({ answer }) => answer === 'never')
                .map(({ placed: each, name, option }) => ({ kind: 'objects' as const, id: each.object.objectId, name, option })),
            ...[...npcs].flatMap(([id, options]) =>
                options.filter(({ answer }) => answer === 'never').map(({ name, option }) => ({ kind: 'npcs' as const, id, name, option })),
            ),
            ...items
                .filter(({ answer }) => answer === 'never')
                .map(({ key: id, name, option }) => ({ kind: 'items' as const, id, name, option })),
        ];
        const known = process.argv.includes('--rewrite-known') ? undefined : (JSON.parse(readFileSync(KNOWN_DEAD, 'utf8')) as KnownDead);
        writeFileSync(KNOWN_DEAD, written(listOf(all, known)));
    }

    const report = reportOf({
        never: groupClicks(clicks.filter(click => click.answer === 'never' && !click.later)),
        later: groupLaterForms(clicks.filter(click => click.answer === 'never' && click.later)),
        quest: groupClicks(clicks.filter(click => click.answer === 'quest')),
        items,
        listNames: lists.map(list => list.name),
        facts: {
            objects: placed.length,
            squares: chunkManager.regionMap.size,
            unread,
            npcs: spawned.size,
            items: Object.keys(itemMap).length,
            tiles: reach.size,
        },
    });
    const [reportFile] = values('--report');
    const [tsvFile] = values('--tsv');
    if (reportFile) {
        // What people wrote under the register is kept
        let kept = '';
        try {
            kept = readFileSync(resolve(reportFile), 'utf8').split('<!-- notes -->')[1] ?? '';
        } catch {}
        writeFileSync(resolve(reportFile), `${report}\n<!-- notes -->${kept || '\n'}`);
    }
    if (tsvFile) {
        writeFileSync(resolve(tsvFile), tsvOf(clicks.filter(click => click.reached && !click.later)));
    }
    console.log(report.split('\n').slice(0, 40).join('\n'));
    process.exit(0);
};

main().catch(error => {
    console.error(error);
    process.exit(1);
});
