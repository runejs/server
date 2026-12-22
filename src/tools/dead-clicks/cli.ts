import { readFileSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { findNpc, findObject, itemMap, npcDefinition, npcSpawns } from '@engine/config/config-handler';
import { dataPath } from '@engine/config/data-dir';
import type { NpcDetails } from '@engine/config/npc-config';
import { type NpcSpawn, loadNpcSpawnConfigurations } from '@engine/config/npc-spawn-config';
import { activateGameWorld } from '@engine/world';
import { Position } from '@engine/world/position';
import { ManualTickDriver } from '@engine/world/tick-driver';
import { logger } from '@runejs/common';
import { filestore, loadServerConfiguration } from '@server/game/game-server';
import { walk } from '../npc-combat-import';
import { type Answer, itemAnswer, keepOutOfTheCatalogue, npcAnswer, objectAnswer, pinnedObjectIds } from './answers';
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
 * What it cannot see: a hook that answers and then does nothing, or says so itself; objects content puts in the
 * world; map squares whose scenery the cache's keys do not open (counted in the report).
 */

/** The whole world of map squares, far past the 435's last one. */
const SQUARES = { x: 128, y: 256 };

const npcOf = (key: string | number): NpcDetails | null => {
    try {
        return findNpc(key);
    } catch {
        return null;
    }
};

const values = (name: string): string[] =>
    process.argv.flatMap((arg, i) => (arg === name && process.argv[i + 1] ? [process.argv[i + 1]] : []));

const real = (option: string | null | undefined): option is string => !!option && option.toLowerCase() !== 'hidden';

/** What an object or NPC can show as: itself, or each of the forms a varbit or varp turns it into; the first is a new player's. */
const formsOf = <T>(
    self: T,
    children: (number | undefined)[] | undefined,
    find: (id: number) => T | null,
): { form: T; later: boolean; morphed: boolean }[] => {
    if (!children?.length) {
        return [{ form: self, later: false, morphed: false }];
    }
    const forms = new Map<number, { form: T; later: boolean; morphed: boolean }>();
    children.forEach((child, value) => {
        const form = child !== undefined && child >= 0 && child !== 65535 && !forms.has(child) ? find(child) : null;
        if (form) {
            forms.set(child!, { form, later: value !== 0, morphed: true });
        }
    });
    return [...forms.values()];
};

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

    // Objects: an answer depends on the id and the option, and on the tile where a hook is pinned to one
    const placed: { placed: PlacedObject; answered: string[] }[] = [];
    const dead: { placed: PlacedObject; name: string; option: string; index: number; answer: Exclude<Answer, 'always'>; later: boolean }[] =
        [];
    const pinned = pinnedObjectIds();
    const known = new Map<string, Answer>();
    for (const { objects, mapFile } of chunkManager.regionMap.values()) {
        for (const object of objects) {
            const config = findObject(object.objectId);
            if (!config) {
                continue;
            }
            const bridged = (mapFile.tileSettings[1][object.x & 63][object.y & 63] & 0x2) === 2;
            const at = { x: object.x, y: object.y, level: object.level - (bridged ? 1 : 0) };
            const each: PlacedObject = { object, at };
            const answered: string[] = [];
            for (const { form, later } of formsOf(config, config.configChangeDest, findObject)) {
                (form.options ?? []).forEach((given, index) => {
                    if (!real(given)) {
                        return;
                    }
                    const option = given.toLowerCase();
                    const key = `${object.objectId}|${option}${pinned.has(object.objectId) ? `|${at.x},${at.y},${at.level}` : ''}`;
                    let answer = known.get(key);
                    if (answer === undefined) {
                        answer = objectAnswer(object, form, new Position(at.x, at.y, at.level), option);
                        known.set(key, answer);
                    }
                    if (answer !== 'never') {
                        answered.push(option);
                    }
                    if (answer !== 'always') {
                        dead.push({ placed: each, name: form.name ?? '(no name)', option, index, answer, later });
                    }
                });
            }
            placed.push({ placed: each, answered });
        }
    }

    const reach = new Reach(world, placed, landings([join('src', 'plugins'), dataPath('config')]));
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
    const npcAnswers = new Map<string, Answer>();
    for (const { key, at, lists: on } of spawned.values()) {
        const npc = npcOf(key);
        if (!npc) {
            continue;
        }
        // As the NPC in the world has them (Npc.applyDetails): its forms and options are its cache definition's
        const definition = npcDefinition(npc.gameId);
        for (const { form, later, morphed } of formsOf(npc, definition?.childrenIds, npcOf)) {
            ((morphed ? form.options : undefined) ?? definition?.options ?? npc.options ?? []).forEach((given, index) => {
                if (!real(given)) {
                    return;
                }
                const option = given.toLowerCase();
                const id = `${key}|${morphed ? form.key : ''}|${option}`;
                const answer = npcAnswers.get(id) ?? npcAnswer(npc, morphed ? form : null, at, option);
                npcAnswers.set(id, answer);
                if (answer === 'always') {
                    return;
                }
                clicks.push({
                    kind: 'npc',
                    id: form.gameId,
                    base: npc.gameId,
                    key: form.key,
                    name: form.name ?? '(no name)',
                    option,
                    answer,
                    later,
                    at: { x: at.x, y: at.y, level: at.level },
                    tier: places.tierOf(at),
                    place: places.nameOf(at),
                    reached: [-1, 0, 1].some(dx => [-1, 0, 1].some(dy => reach.has({ x: at.x + dx, y: at.y + dy, level: at.level }))),
                    scripted: scripts.has('npc', form.gameId, index + 1),
                    lists: on,
                });
            });
        }
    }

    const sources = itemSources({
        shop: walk(dataPath('config', 'shops'), '.json'),
        drop: walk(dataPath('config', 'npcs'), '.json'),
        ground: walk(dataPath('config', 'item-spawns'), '.json'),
        content: walk(join('src', 'plugins'), '.ts').filter(file => !file.endsWith('.test.ts')),
    });
    const items: DeadItem[] = [];
    for (const item of Object.values(itemMap)) {
        // Notes and the like have no options of their own
        if (item.key.endsWith(':noted')) {
            continue;
        }
        (item.inventoryOptions ?? []).forEach((given, index) => {
            if (!real(given)) {
                return;
            }
            const { option, answer } = itemAnswer(item.gameId, index + 1);
            if (answer !== 'always') {
                items.push({
                    id: item.gameId,
                    key: item.key,
                    name: item.name ?? item.key,
                    option,
                    answer,
                    members: item.members,
                    sources: sources(item.key),
                    scripted: scripts.has('obj', item.gameId, index + 1),
                });
            }
        });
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
