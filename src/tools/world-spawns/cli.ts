import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { Js5Store } from '@engine/cache/js5';
import { decodeNpcFile } from '@engine/cache/npc-codec';
import { findNpc, npcIdMap, npcSpawns } from '@engine/config/config-handler';
import { dataPath } from '@engine/config/data-dir';
import type { NpcSpawnConfiguration } from '@engine/config/npc-spawn-config';
import { activateGameWorld } from '@engine/world';
import { Position } from '@engine/world/position';
import { ManualTickDriver } from '@engine/world/tick-driver';
import { loadServerConfiguration } from '@server/game/game-server';
import { RENAMED, read2004scapeNpcs, readPack } from '../npc-combat-import';
import {
    ADDED_BY_2006,
    DUPLICATE_DISTANCE,
    type Exclusion,
    GONE_BY_2006,
    HELD,
    type IdClass,
    LEFT_TO_CONTENT,
    classifyId,
    exclusionOf,
    placedBy2006,
    wanderOf,
} from './classify';
import { type Placement, readPlacements } from './placements';

/**
 * `npm run npcs:spawns-2004scape -- --2004scape <Server/data/src> [--write] [--report <file.md>] [--config <dir>]`:
 * the world's NPC spawns from 2004scape's maps (the game of 18 May 2004), checked against the 435 cache.
 *
 * - An id is imported only where it is the same NPC in the 435 cache (classify.ts): the same name, with its models
 *   or remade ones, or renamed with the same models. Others are reported for review, never imported.
 * - A placement is left out on a tile the 435 map does not let anyone stand on (fishing spots and swimming birds
 *   excepted), within DUPLICATE_DISTANCE of a hand-placed spawn of the same NPC, or when it is one NPC (a person
 *   2004scape places at most twice) that we already place somewhere: hand-placed spawns always win.
 * - Wander ranges are 2004scape's (`wanderrange`, 5 when unset; none for `moverestrict=nomove`); every NPC faces
 *   south, as 2004scape's start. Its `indoors`/`outdoors` restrictions are not modelled.
 *
 * Writes data/config/npc-spawns/2004scape/m<x>_<y>.json, one file per map square, replacing what an earlier run
 * wrote there; everything else under npc-spawns is hand-placed and read, never written. Deterministic: the same
 * sources give the same files. Without --write it only reports.
 */

const GENERATED_DIR = '2004scape';
/** What blocks standing on a tile, besides its blocked flag (pathfinding's mask, without the directions). */
const BLOCKING = 0x1280100;

const arg = (name: string): string | undefined => {
    const index = process.argv.indexOf(name);
    return index >= 0 ? process.argv[index + 1] : undefined;
};

interface HandSpawn {
    id: number;
    x: number;
    y: number;
    level: number;
}

const readSpawnFiles = (dir: string, skip: string): NpcSpawnConfiguration[] =>
    readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (path === skip) {
            return [];
        }
        if (statSync(path).isDirectory()) {
            return readSpawnFiles(path, skip);
        }
        return name.endsWith('.json') ? (JSON.parse(readFileSync(path, 'utf8')) as NpcSpawnConfiguration[]) : [];
    });

const idOfKey = (key: string): number | null => {
    try {
        return findNpc(key).gameId;
    } catch {
        return null;
    }
};

interface Row {
    placement: Placement;
    key: string | null;
    name2004: string | null;
    name435: string | null;
    wander: number;
    idClass: IdClass;
    exclusion: Exclusion | null;
}

const main = async (): Promise<void> => {
    const source = arg('--2004scape');
    if (!source) {
        throw new Error("Name 2004scape's data/src with --2004scape.");
    }
    const sourceCacheDir = await loadServerConfiguration(arg('--config'));
    if (sourceCacheDir === null) {
        throw new Error('No usable server config.');
    }
    const outDir = dataPath('config', 'npc-spawns', GENERATED_DIR);

    // Hand-placed spawns: the data's, outside the generated folder, and the mods'
    const hand: HandSpawn[] = [];
    for (const spawn of readSpawnFiles(dataPath('config', 'npc-spawns'), outDir)) {
        const id = idOfKey(spawn.npc);
        if (id !== null) {
            hand.push({ id, x: spawn.spawn_x, y: spawn.spawn_y, level: spawn.spawn_level ?? 0 });
        }
    }
    for (const spawn of npcSpawns.filter(spawn => !spawn.npcKey.startsWith('rs:'))) {
        const id = idOfKey(spawn.npcKey);
        if (id !== null) {
            hand.push({ id, x: spawn.spawnPosition.x, y: spawn.spawnPosition.y, level: spawn.spawnPosition.level });
        }
    }
    const handIds = new Set(hand.map(spawn => spawn.id));

    // The map's collision is the world's, one that never ticks, judged on the map and its scenery alone: with no
    // NPCs in it, whose init hooks may place objects, so an earlier run's spawns never change what this one finds
    npcSpawns.length = 0;
    const world = await activateGameWorld(new ManualTickDriver());

    const definitions2004 = read2004scapeNpcs(source);
    const models2004 = readPack(join(source, 'pack', 'model.pack'));
    const cache435 = new Map([...Js5Store.open(sourceCacheDir).groupFiles(2, 9)].map(([id, file]) => [id, decodeNpcFile(id, file)]));
    // Where the game had them by 2006: a moved placement goes to its new tile and square, and is checked there
    // Where the game had them by 2006: a moved placement goes to its new tile and square, and is checked there; the
    // NPCs added by then join, under their 435 ids
    const placements: (Placement & { movedBy?: string; was?: number; addedBy?: string; wander?: number })[] = [
        ...readPlacements(source)
            .map(placedBy2006)
            .map(placement => (placement.movedBy ? { ...placement, square: `${placement.x >> 6}_${placement.y >> 6}` } : placement)),
        ...ADDED_BY_2006.map(({ id, at, wander, source: addedBy }) => ({
            id,
            ...at,
            square: `${at.x >> 6}_${at.y >> 6}`,
            addedBy,
            wander: wander ?? 0,
        })),
    ];
    const placementsOfType = new Map<number, number>();
    for (const { id } of placements) {
        placementsOfType.set(id, (placementsOfType.get(id) ?? 0) + 1);
    }

    const classes = new Map<number, IdClass>();
    const classOf = (id: number): IdClass => {
        if (!classes.has(id)) {
            const props = definitions2004.get(id)?.props ?? {};
            const models = Object.keys(props)
                .filter(name => /^model\d+$/.test(name))
                .sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)))
                .map(name => models2004.get(props[name]) ?? -1);
            const in435 = cache435.get(id);
            classes.set(
                id,
                in435
                    ? classifyId(
                          { name: props.name, models },
                          {
                              name: in435.name,
                              models: in435.models,
                              forms: (in435.transforms?.children ?? []).map(child => cache435.get(child)?.name),
                          },
                          RENAMED,
                      )
                    : 'other',
            );
        }
        return classes.get(id)!;
    };

    const walkable = ({ x, y, level }: Placement): boolean => {
        const position = new Position(x, y, level);
        if (world.chunkManager.getTile(position).blocked) {
            return false;
        }
        const map = world.chunkManager.getChunkForWorldPosition(position).collisionMap;
        return ((map.adjacency[x - map.insetX][y - map.insetY] ?? 0) & BLOCKING) === 0;
    };

    const rows: Row[] = placements.map(placement => {
        // An added NPC is the 435's by its id; a 2004scape one is checked
        // An added NPC, or one a rework replaced, is the 435's by its id; a 2004scape one is checked
        const idClass: IdClass = placement.addedBy || placement.was !== undefined ? 'same' : classOf(placement.id);
        const name435 = cache435.get(placement.id)?.name ?? null;
        // A replaced NPC wanders as 2004scape's did
        const props = placement.addedBy ? {} : (definitions2004.get(placement.was ?? placement.id)?.props ?? {});
        const exclusion = exclusionOf({
            idClass,
            name435: name435?.toLowerCase() ?? null,
            walkable: walkable(placement),
            handSpawnNear: hand.some(
                spawn =>
                    spawn.id === placement.id &&
                    spawn.level === placement.level &&
                    Math.abs(spawn.x - placement.x) <= DUPLICATE_DISTANCE &&
                    Math.abs(spawn.y - placement.y) <= DUPLICATE_DISTANCE,
            ),
            handSpawnAnywhere: handIds.has(placement.id),
            placementsOfType: placementsOfType.get(placement.id) ?? 0,
            goneBy2006: GONE_BY_2006.find(gone => gone.id === placement.id && gone.square === placement.square)?.source,
            leftToContent: LEFT_TO_CONTENT.find(
                ({ id, at }) => id === placement.id && at.x === placement.x && at.y === placement.y && at.level === placement.level,
            )?.content,
            held: HELD.find(({ from, to }) => placement.x >= from.x && placement.x <= to.x && placement.y >= from.y && placement.y <= to.y)
                ?.reason,
        });
        return {
            placement,
            key: npcIdMap[placement.id] ?? null,
            name2004: props.name ?? null,
            name435,
            // An added NPC wanders as its source says (none otherwise), a moved one as its entry says, any other as
            // 2004scape's type
            wander: placement.addedBy ? (placement.wander ?? 0) : (placement.wander ?? wanderOf(props)),
            idClass,
            exclusion,
        };
    });

    const imported = rows.filter(row => !row.exclusion && row.key);
    const bySquare = new Map<string, NpcSpawnConfiguration[]>();
    for (const row of imported) {
        const { x, y, level, square } = row.placement;
        const spawns = bySquare.get(square) ?? [];
        spawns.push({
            npc: row.key!,
            spawn_x: x,
            spawn_y: y,
            ...(level ? { spawn_level: level } : {}),
            movement_radius: row.wander,
            face: 'SOUTH',
        });
        bySquare.set(square, spawns);
    }

    const summary = summarise(rows, imported.length);
    console.log(summary);
    const report = arg('--report');
    if (report) {
        writeFileSync(resolve(report), reviewReport(rows, summary));
        console.log(`Report: ${resolve(report)}`);
    }
    if (process.argv.includes('--write')) {
        // Only what an earlier run wrote is replaced
        if (existsSync(outDir)) {
            for (const name of readdirSync(outDir).filter(name => /^m\d+_\d+\.json$/.test(name))) {
                rmSync(join(outDir, name));
            }
        }
        mkdirSync(outDir, { recursive: true });
        const order = (a: NpcSpawnConfiguration, b: NpcSpawnConfiguration) =>
            (a.spawn_level ?? 0) - (b.spawn_level ?? 0) || a.spawn_x - b.spawn_x || a.spawn_y - b.spawn_y || a.npc.localeCompare(b.npc);
        for (const [square, spawns] of bySquare) {
            writeFileSync(join(outDir, `m${square}.json`), `${JSON.stringify(spawns.sort(order), null, 4)}\n`);
        }
        console.log(`Wrote ${imported.length} spawns in ${bySquare.size} files to ${outDir}.`);
    }
    process.exit(0);
};

const reasonOf = (exclusion: Exclusion): string =>
    exclusion.reason === 'id'
        ? `id is ${exclusion.idClass === 'unnamed' ? 'nameless' : 'another NPC'} in 435`
        : exclusion.reason === 'era'
          ? `gone by 2006 (${exclusion.source})`
          : exclusion.reason === 'held'
            ? `held (${exclusion.why})`
            : exclusion.reason === 'content'
              ? `spawned by content (${exclusion.content})`
              : exclusion.reason;

const summarise = (rows: Row[], imported: number): string => {
    const counts = new Map<string, number>();
    for (const row of rows) {
        const reason = row.exclusion ? reasonOf(row.exclusion) : row.key ? 'imported' : 'no key';
        counts.set(reason, (counts.get(reason) ?? 0) + 1);
    }
    return [
        `${rows.length} placements; ${imported} imported.`,
        ...[...counts].sort((a, b) => b[1] - a[1]).map(([reason, count]) => `  ${reason}: ${count}`),
    ].join('\n');
};

/**
 * For review: the NPCs imported under another name (the same NPC renamed by 2006), and everything left out, by
 * reason; each id with where it was placed and what 435 calls it.
 */
const reviewReport = (rows: Row[], summary: string): string => {
    const lines = [
        '# World spawns from 2004scape: renamed, and left out',
        '',
        'Generated by `npm run npcs:spawns-2004scape`.',
        '',
        '```',
        summary,
        '```',
        '',
    ];
    const groups = new Map<string, Row[]>();
    const renamed = rows.filter(row => !row.exclusion && row.idClass === 'renamed');
    if (renamed.length) {
        groups.set('imported, renamed by 2006: the same models, or a reviewed rename', renamed);
    }
    const added = rows.filter(row => (row.placement as { addedBy?: string }).addedBy);
    if (added.length) {
        groups.set("added by 2006, not on 2004scape's map (ADDED_BY_2006, each with its source)", added);
    }
    const moved = rows.filter(row => !row.exclusion && (row.placement as { movedBy?: string }).movedBy);
    if (moved.length) {
        groups.set('imported where the game had moved them by 2006 (MOVED_BY_2006, each with its source)', moved);
    }
    const transforming = rows.filter(row => !row.exclusion && row.idClass === 'transforms');
    if (transforming.length) {
        groups.set('imported, nameless in 435 but turning into an NPC of their 2004 name', transforming);
    }
    for (const row of rows.filter(row => row.exclusion)) {
        const reason = `left out: ${reasonOf(row.exclusion!)}`;
        groups.set(reason, [...(groups.get(reason) ?? []), row]);
    }
    for (const [reason, members] of groups) {
        lines.push(`## ${reason} (${members.length})`, '', '| Id | 2004scape | 435 | Placements | Where |', '|---|---|---|---|---|');
        const byId = new Map<number, Row[]>();
        for (const row of members) {
            byId.set(row.placement.id, [...(byId.get(row.placement.id) ?? []), row]);
        }
        for (const [id, of] of [...byId].sort((a, b) => a[0] - b[0])) {
            const where = of
                .slice(0, 4)
                .map(({ placement: p }) => `${p.x},${p.y}${p.level ? `,${p.level}` : ''}`)
                .join('; ');
            lines.push(
                `| ${id} | ${of[0].name2004 ?? '-'} | ${of[0].name435 ?? '(none)'} | ${of.length} | ${where}${of.length > 4 ? '; …' : ''} |`,
            );
        }
        lines.push('');
    }
    return `${lines.join('\n')}\n`;
};

main().catch(error => {
    console.error(error);
    process.exit(1);
});
