import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { Js5Store } from '@engine/cache/js5';
import { decodeNpcFile } from '@engine/cache/npc-codec';
import { findNpc, npcIdMap, npcSpawns } from '@engine/config/config-handler';
import { dataPath } from '@engine/config/data-dir';
import type { NpcSpawnConfiguration } from '@engine/config/npc-spawn-config';
import { activateGameWorld } from '@engine/world';
import type { Direction } from '@engine/world/direction';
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
    MISPLACED,
    MOVED_BY_2006,
    STANDS_STILL,
    classifyId,
    exclusionOf,
    placedBy2006,
    wanderOf,
} from './classify';
import { type Placement, floorFlagsOf, readPlacements } from './placements';
import { type Provenance, placementKey, provenances } from './provenance';

/**
 * `npm run npcs:spawns -- --source <maps, pack and scripts> [--compare <2004scape's data/src>] [--write]
 * [--report <file.md>] [--config <dir>]`: the world's NPC spawns from a source's maps (Lost City's content-377, for
 * the game of May 2006; or 2004scape's data/src), checked against the 435 cache.
 *
 * UNVERIFIED (WS-32): where the NPCs stand is Lost City's community list, not Jagex data: only a map's terrain and
 * scenery are Jagex's. The --report gives every map square's provenance. A recording or a dated source that places an
 * NPC settles that one: it goes into classify.ts's sourced lists, with its source.
 *
 * - An id is imported only where it is the same NPC in the 435 cache (classify.ts): the same name, with its models
 *   or remade ones, renamed with the same models or on the reviewed list, or a nameless one that turns into an NPC of
 *   the name. Others are reported for review, never imported.
 * - A placement is left out on a tile whose floor the 435 map blocks and the source's own map does not, as the area
 *   changed since (fishing spots and swimming birds excepted), within DUPLICATE_DISTANCE of a hand-placed spawn of the same NPC, or when it is one NPC (a person
 *   the source places at most twice) that we already place somewhere: hand-placed spawns always win.
 * - The sourced lists (MOVED, ADDED and GONE_BY_2006, MISPLACED, HELD, LEFT_TO_CONTENT) correct the source towards late 2006;
 *   each entry that matches nothing in the source is reported, and an added NPC the source already has is skipped.
 * - Wander ranges are the source's (`wanderrange`, 5 when unset; none for `moverestrict=nomove`); every NPC faces
 *   south, but for those MOVED_BY_2006 turns. The source's `indoors`/`outdoors` restrictions are not modelled.
 * - With --report, each placement's provenance (provenance.ts): carried from 2004scape's map (--compare), the
 *   source's own spawn list, or community content, by `git blame` of the source's maps.
 *
 * Writes data/config/npc-spawns/imported/m<x>_<y>.json, one file per map square, replacing what an earlier run wrote
 * there; everything else under npc-spawns is hand-placed and read, never written. Deterministic: the same sources
 * give the same files. Without --write it only reports.
 */

const GENERATED_DIR = 'imported';
/** A map tile's blocked floor flag, in the source's maps as in the 435's. */
const FLOOR_BLOCKED = 1;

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

type SourcedPlacement = Placement & {
    movedBy?: string;
    was?: number;
    addedBy?: string;
    wander?: number;
    face?: Direction;
    unverified?: string;
};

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

const sameTile = (a: { x: number; y: number; level: number }, b: { x: number; y: number; level: number }): boolean =>
    a.x === b.x && a.y === b.y && a.level === b.level;

/** The sourced list entries that match nothing in the source, and the added NPCs the source already places. */
const checkEntries = (source: Placement[]): { unused: string[]; alreadyInSource: Set<number> } => {
    const unused: string[] = [];
    for (const move of MOVED_BY_2006) {
        if (!source.some(p => p.id === move.id && sameTile(p, move.from))) {
            unused.push(`MOVED_BY_2006: ${move.id} at ${move.from.x},${move.from.y},${move.from.level}`);
        }
    }
    for (const gone of GONE_BY_2006) {
        if (!source.some(p => p.id === gone.id && p.square === gone.square)) {
            unused.push(`GONE_BY_2006: ${gone.id} in ${gone.square}`);
        }
    }
    for (const left of LEFT_TO_CONTENT) {
        if (!source.some(p => p.id === left.id && sameTile(p, left.at))) {
            unused.push(`LEFT_TO_CONTENT: ${left.id} at ${left.at.x},${left.at.y},${left.at.level}`);
        }
    }
    for (const { id, at } of MISPLACED) {
        if (!source.some(p => p.id === id && sameTile(p, at))) {
            unused.push(`MISPLACED: ${id} at ${at.x},${at.y},${at.level}`);
        }
    }
    for (const held of HELD) {
        if (!source.some(p => p.x >= held.from.x && p.x <= held.to.x && p.y >= held.from.y && p.y <= held.to.y)) {
            unused.push(`HELD: ${held.from.x},${held.from.y} to ${held.to.x},${held.to.y}`);
        }
    }
    const alreadyInSource = new Set<number>();
    ADDED_BY_2006.forEach((added, index) => {
        if (source.some(p => p.id === added.id && p.square === `${added.at.x >> 6}_${added.at.y >> 6}`)) {
            alreadyInSource.add(index);
        }
    });
    return { unused, alreadyInSource };
};

interface Row {
    placement: SourcedPlacement;
    key: string | null;
    nameSource: string | null;
    name435: string | null;
    wander: number;
    idClass: IdClass;
    exclusion: Exclusion | null;
    provenance?: Provenance;
}

const main = async (): Promise<void> => {
    const source = arg('--source');
    if (!source) {
        throw new Error('Name the source (a folder with maps/, pack/ and scripts/) with --source.');
    }
    const compare = arg('--compare');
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

    const definitions = read2004scapeNpcs(source);
    const models = readPack(join(source, 'pack', 'model.pack'));
    const cache435 = new Map([...Js5Store.open(sourceCacheDir).groupFiles(2, 9)].map(([id, file]) => [id, decodeNpcFile(id, file)]));
    const raw = readPlacements(source);
    const { unused, alreadyInSource } = checkEntries(raw);
    // Where the game had them by 2006: a moved placement goes to its new tile and square, and is checked there; the
    // NPCs added by then join under their 435 ids, unless the source already places them
    const placements: SourcedPlacement[] = [
        ...raw
            .map(placedBy2006)
            .map(placement => (placement.movedBy ? { ...placement, square: `${placement.x >> 6}_${placement.y >> 6}` } : placement)),
        ...ADDED_BY_2006.filter((_, index) => !alreadyInSource.has(index)).map(({ id, at, wander, source: addedBy }) => ({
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
            const props = definitions.get(id)?.props ?? {};
            const modelIds = Object.keys(props)
                .filter(name => /^model\d+$/.test(name))
                .sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)))
                .map(name => models.get(props[name]) ?? -1);
            const in435 = cache435.get(id);
            classes.set(
                id,
                in435
                    ? classifyId(
                          { name: props.name, models: modelIds, multi: !!(props.multivar || props.multinpc) },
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

    // A placement on a tile the 435 map's floor blocks stands where the area changed after the source's map, unless
    // the source's own map (Jagex's) blocks it too: then the NPC was put there on purpose, behind a counter, at a bar,
    // in a swamp, as OSRS still shows many of them. Scenery standing on the tile says nothing either way: the game
    // places an NPC wherever its spawn says, and bankers stand on their booths' tiles.
    const sourceFloor = floorFlagsOf(source);
    const walkable = ({ x, y, level }: Placement): boolean =>
        !world.chunkManager.getTile(new Position(x, y, level)).blocked || (sourceFloor(x, y, level) & FLOOR_BLOCKED) !== 0;

    // Where each of the source's placements came from, for the report: its maps' history
    const provenance = arg('--report') ? provenances(source, compare, raw) : null;

    const rows: Row[] = placements.map(placement => {
        // An added NPC, or one a rework replaced, is the 435's by its id; one of the source's is checked
        const idClass: IdClass = placement.addedBy || placement.was !== undefined ? 'same' : classOf(placement.id);
        const name435 = cache435.get(placement.id)?.name ?? null;
        // A replaced NPC wanders as the source's did
        const props = placement.addedBy ? {} : (definitions.get(placement.was ?? placement.id)?.props ?? {});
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
            leftToContent: LEFT_TO_CONTENT.find(({ id, at }) => id === placement.id && sameTile(at, placement))?.content,
            misplaced: MISPLACED.find(({ id, at }) => id === placement.id && sameTile(at, placement))?.source,
            held: HELD.find(({ from, to }) => placement.x >= from.x && placement.x <= to.x && placement.y >= from.y && placement.y <= to.y)
                ?.reason,
        });
        const original = placement.was !== undefined || placement.movedBy ? undefined : placement;
        return {
            placement,
            key: npcIdMap[placement.id] ?? null,
            nameSource: props.name ?? null,
            name435,
            // An added NPC wanders as its source says (none otherwise), a moved one as its entry says, any other as
            // the source's type
            wander: placement.addedBy
                ? (placement.wander ?? 0)
                : (placement.wander ?? (STANDS_STILL.has(placement.id) ? 0 : wanderOf(props))),
            idClass,
            exclusion,
            provenance: original && provenance ? provenance.get(placementKey(original)) : undefined,
        };
    });

    const imported = rows.filter(row => !row.exclusion && row.key);
    const bySquare = new Map<string, NpcSpawnConfiguration[]>();
    for (const row of imported) {
        const { x, y, level, square, face, unverified } = row.placement;
        const spawns = bySquare.get(square) ?? [];
        spawns.push({
            npc: row.key!,
            spawn_x: x,
            spawn_y: y,
            ...(level ? { spawn_level: level } : {}),
            movement_radius: row.wander,
            face: face ?? 'SOUTH',
            ...(unverified ? { ___unverified: unverified } : {}),
        });
        bySquare.set(square, spawns);
    }

    const summary = summarise(rows, imported.length, unused, alreadyInSource.size);
    console.log(summary);
    const report = arg('--report');
    if (report) {
        writeFileSync(resolve(report), reviewReport(rows, summary, unused, source));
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
          : exclusion.reason === 'misplaced'
            ? `misplaced (${exclusion.source})`
            : exclusion.reason === 'held'
              ? `held (${exclusion.why})`
              : exclusion.reason === 'content'
                ? `spawned by content (${exclusion.content})`
                : exclusion.reason;

const summarise = (rows: Row[], imported: number, unused: string[], alreadyInSource: number): string => {
    const counts = new Map<string, number>();
    for (const row of rows) {
        const reason = row.exclusion ? reasonOf(row.exclusion) : row.key ? 'imported' : 'no key';
        counts.set(reason, (counts.get(reason) ?? 0) + 1);
    }
    return [
        `${rows.length} placements; ${imported} imported.`,
        ...[...counts].sort((a, b) => b[1] - a[1]).map(([reason, count]) => `  ${reason}: ${count}`),
        ...(alreadyInSource ? [`  ADDED_BY_2006 entries the source already places, skipped: ${alreadyInSource}`] : []),
        ...unused.map(entry => `  UNUSED ENTRY (matches nothing in the source): ${entry}`),
    ].join('\n');
};

const provenanceName = (provenance: Provenance | undefined): string =>
    !provenance
        ? 'sourced list'
        : provenance.kind === 'carried'
          ? 'carried from 2004'
          : provenance.kind === 'spawn-list'
            ? 'spawn list'
            : provenance.tagged
              ? 'community, tagged'
              : 'community';

/**
 * For review: per map square, where its imported spawns came from; the sourced list entries that matched nothing;
 * the NPCs imported under another name, moved, added or transforming; and everything left out, by reason.
 */
const reviewReport = (rows: Row[], summary: string, unused: string[], source: string): string => {
    const lines = [
        '# World spawns: provenance, corrections, and what was left out',
        '',
        `Generated by \`npm run npcs:spawns\` from ${source}.`,
        '',
        '```',
        summary,
        '```',
        '',
    ];
    if (unused.length) {
        lines.push('## Sourced entries that match nothing in the source', '', ...unused.map(entry => `- ${entry}`), '');
    }

    // Provenance by square: what each square's imported spawns are, and the commits behind those not carried
    const imported = rows.filter(row => !row.exclusion && row.key);
    const kinds = ['carried from 2004', 'spawn list', 'community, tagged', 'community', 'sourced list'];
    const bySquare = new Map<string, Row[]>();
    for (const row of imported) {
        bySquare.set(row.placement.square, [...(bySquare.get(row.placement.square) ?? []), row]);
    }
    const totals = new Map(kinds.map(kind => [kind, 0]));
    for (const row of imported) {
        totals.set(provenanceName(row.provenance), (totals.get(provenanceName(row.provenance)) ?? 0) + 1);
    }
    lines.push(
        '## Provenance of the imported spawns',
        '',
        'NPC placements are server data, in no cache. "carried from 2004": also in 2004scape\'s map. "spawn list": the',
        'source\'s own spawn-list commits (dated findings, no source per spawn). "community": a content change (a quest, a',
        'feature), "tagged" when marked as the revision\'s own; importable, but marked, as 2009scape\'s are. "sourced list":',
        'one of our MOVED/ADDED_BY_2006 entries, which carry their own source.',
        '',
        `Totals: ${kinds.map(kind => `${kind} ${totals.get(kind)}`).join(', ')}.`,
        '',
        `| Square | ${kinds.join(' | ')} | Commits |`,
        `|---|${kinds.map(() => '---').join('|')}|---|`,
    );
    for (const [square, of] of [...bySquare].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))) {
        const counts = kinds.map(kind => of.filter(row => provenanceName(row.provenance) === kind).length);
        const commits = [
            ...new Set(
                of
                    .map(row => row.provenance)
                    .filter((p): p is Exclude<Provenance, { kind: 'carried' }> => !!p && p.kind !== 'carried')
                    .map(p => `${p.commit} ${p.summary.slice(0, 50)}`),
            ),
        ];
        lines.push(`| ${square} | ${counts.join(' | ')} | ${commits.join('; ')} |`);
    }
    lines.push('');

    const groups = new Map<string, Row[]>();
    const add = (title: string, members: Row[]) => {
        if (members.length) {
            groups.set(title, members);
        }
    };
    add(
        'imported, renamed by 2006: the same models, or a reviewed rename',
        rows.filter(row => !row.exclusion && row.idClass === 'renamed'),
    );
    add(
        "added by 2006, not on the source's map (ADDED_BY_2006, each with its source)",
        rows.filter(row => row.placement.addedBy),
    );
    add(
        'imported where, or as widely wandering as, the game had them by 2006 (MOVED_BY_2006, each with its source)',
        rows.filter(row => !row.exclusion && row.placement.movedBy),
    );
    add(
        "imported, nameless in 435 but turning into an NPC of the source's name",
        rows.filter(row => !row.exclusion && row.idClass === 'transforms'),
    );
    for (const row of rows.filter(row => row.exclusion)) {
        const reason = `left out: ${reasonOf(row.exclusion!)}`;
        groups.set(reason, [...(groups.get(reason) ?? []), row]);
    }
    for (const [reason, members] of groups) {
        lines.push(`## ${reason} (${members.length})`, '', '| Id | Source | 435 | Placements | Where |', '|---|---|---|---|---|');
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
                `| ${id} | ${of[0].nameSource ?? '-'} | ${of[0].name435 ?? '(none)'} | ${of.length} | ${where}${of.length > 4 ? '; …' : ''} |`,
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
