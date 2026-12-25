import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { decodeItemFile } from '@engine/cache/item-codec';
import { Js5Store } from '@engine/cache/js5';
import { findItem, itemIdMap, itemSpawns, npcSpawns } from '@engine/config/config-handler';
import { dataPath } from '@engine/config/data-dir';
import type { ItemSpawnConfiguration } from '@engine/config/item-spawn-config';
import { activateGameWorld } from '@engine/world';
import { Position } from '@engine/world/position';
import { ManualTickDriver } from '@engine/world/tick-driver';
import { loadServerConfiguration } from '@server/game/game-server';
import { readDefinitions, readPack } from '../npc-combat-import';
import { type ItemExclusion, type ItemPlacementFacts, isObjectNow, itemExclusionOf, itemMeant, itemRenamed } from './classify';
import { type Placement, floorFlagsOf, readPlacements } from './placements';
import { type Provenance, placementKey, provenances } from './provenance';

/**
 * The world's ground items from a source in 2004scape's layout (Lost City 377 by default): the objects its maps'
 * OBJ sections place, each where the source lays it, as many as it says, respawning as the object's config says.
 *
 * `npm run items:spawns -- --source <maps, pack and scripts> [--compare <2004scape's data/src>] [--write]
 * [--report <file.md>] [--config <dir>]`
 *
 * UNVERIFIED (WS-32): like the NPCs' (cli.ts), the OBJ sections are the source project's own list, not Jagex data; a
 * recording or a dated source that places an item settles that one. The report gives
 * every placement's provenance by `git blame` of the source's maps. An object is taken by its id, which Lost City
 * 377 shares with the 435 cache, and only when the 435 item of that id has the same name. A hand-placed spawn of the
 * same item within a tile wins; a pile on a tile whose floor the 435 map blocks and the source's map does not is left
 * out (the area changed). Scenery on the tile does not count: items lie on tables.
 *
 * Writes data/config/item-spawns/imported/m<x>_<y>.json, one file per map square, replacing what an earlier run wrote;
 * everything else under item-spawns is hand-placed and read, never written. Deterministic.
 */

const GENERATED_DIR = 'imported';
/** A map tile's blocked floor flag, in the source's maps as in the 435's. */
const FLOOR_BLOCKED = 1;
/** The source engine's respawn when an object's config gives none (Lost City's ObjType.respawnrate). */
const DEFAULT_RESPAWN_TICKS = 100;

const arg = (name: string): string | undefined => {
    const index = process.argv.indexOf(name);
    return index >= 0 ? process.argv[index + 1] : undefined;
};

const readSpawnFiles = (dir: string, skip: string): ItemSpawnConfiguration[] =>
    readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (path === skip) {
            return [];
        }
        if (statSync(path).isDirectory()) {
            return readSpawnFiles(path, skip);
        }
        return name.endsWith('.json') ? (JSON.parse(readFileSync(path, 'utf8')) as ItemSpawnConfiguration[]) : [];
    });

interface HandSpawn {
    id: number;
    x: number;
    y: number;
    level: number;
}

interface Row {
    placement: Placement;
    key: string | null;
    nameSource: string | null;
    name435: string | null;
    /** The 435 item of the id is the source's object renamed (another name, the same model). */
    renamed: boolean;
    respawn: number;
    exclusion: ItemExclusion | null;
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
    const outDir = dataPath('config', 'item-spawns', GENERATED_DIR);

    // Hand-placed spawns: the data's, outside the generated folder, and the mods'
    const gameIdOf = (key: string): number | null => findItem(key)?.gameId ?? null;
    const hand: HandSpawn[] = [];
    for (const spawn of readSpawnFiles(dataPath('config', 'item-spawns'), outDir)) {
        const id = gameIdOf(spawn.item);
        if (id !== null) {
            hand.push({ id, x: spawn.spawn_x, y: spawn.spawn_y, level: spawn.spawn_level ?? 0 });
        }
    }
    for (const spawn of itemSpawns.filter(spawn => !spawn.itemKey.startsWith('rs:'))) {
        const id = gameIdOf(spawn.itemKey);
        if (id !== null) {
            hand.push({ id, x: spawn.spawnPosition.x, y: spawn.spawnPosition.y, level: spawn.spawnPosition.level });
        }
    }

    // The map's floors are the world's, one that never ticks and has no NPCs in it
    npcSpawns.length = 0;
    itemSpawns.length = 0;
    const world = await activateGameWorld(new ManualTickDriver());
    const sourceFloor = floorFlagsOf(source);
    const floorChanged = ({ x, y, level }: Placement): boolean =>
        world.chunkManager.getTile(new Position(x, y, level)).blocked && (sourceFloor(x, y, level) & FLOOR_BLOCKED) === 0;

    const definitions = readDefinitions(source, 'obj');
    const items435 = Js5Store.open(sourceCacheDir).groupFiles(2, 10);
    const models = readPack(join(source, 'pack', 'model.pack'));
    const decoded = new Map<number, { name: string | null; model: number | undefined } | null>();
    const item435 = (id: number): { name: string | null; model: number | undefined } | null => {
        if (!decoded.has(id)) {
            const file = items435.get(id);
            const config = file ? decodeItemFile(id, file) : null;
            decoded.set(id, config ? { name: config.name, model: config.model2d.widgetModel } : null);
        }
        return decoded.get(id)!;
    };

    const written = readPlacements(source, 'OBJ');
    const provenance = arg('--report') ? provenances(source, compare, written, 'OBJ') : null;
    const placements = written.map(placement => ({ ...placement, id: itemMeant(placement.id, placement) }));
    const rows: Row[] = placements.map((placement, index) => {
        const props = definitions.get(placement.id)?.props ?? {};
        const nameSource = props.name ?? null;
        const in435 = item435(placement.id);
        const name435 = in435?.name ?? null;
        const key = itemIdMap[placement.id] ?? null;
        const sourceModel = props.model ? models.get(props.model) : undefined;
        const facts: ItemPlacementFacts = {
            objectNow: isObjectNow(placement.id, placement),
            nameSource,
            name435,
            sameModel: sourceModel !== undefined && sourceModel === in435?.model,
            hasKey: key !== null,
            handSpawnNear: hand.some(
                spawn =>
                    spawn.id === placement.id &&
                    spawn.level === placement.level &&
                    Math.abs(spawn.x - placement.x) <= 1 &&
                    Math.abs(spawn.y - placement.y) <= 1,
            ),
            floorChanged: floorChanged(placement),
        };
        return {
            placement,
            key,
            nameSource,
            name435,
            renamed: itemRenamed(facts),
            respawn: props.respawnrate ? Number(props.respawnrate) : DEFAULT_RESPAWN_TICKS,
            exclusion: itemExclusionOf(facts),
            provenance: provenance?.get(placementKey(written[index])),
        };
    });

    const imported = rows.filter(row => !row.exclusion);
    const bySquare = new Map<string, ItemSpawnConfiguration[]>();
    for (const row of imported) {
        const { x, y, level, square, count } = row.placement;
        const spawns = bySquare.get(square) ?? [];
        spawns.push({
            item: row.key!,
            ...(count && count !== 1 ? { amount: count } : {}),
            spawn_x: x,
            spawn_y: y,
            ...(level ? { spawn_level: level } : {}),
            respawn: row.respawn,
        });
        bySquare.set(square, spawns);
    }

    const summary = summarise(rows, imported.length);
    console.log(summary);
    const report = arg('--report');
    if (report) {
        writeFileSync(resolve(report), reviewReport(rows, summary, source));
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
        const order = (a: ItemSpawnConfiguration, b: ItemSpawnConfiguration) =>
            (a.spawn_level ?? 0) - (b.spawn_level ?? 0) || a.spawn_x - b.spawn_x || a.spawn_y - b.spawn_y || a.item.localeCompare(b.item);
        for (const [square, spawns] of bySquare) {
            writeFileSync(join(outDir, `m${square}.json`), `${JSON.stringify(spawns.sort(order), null, 4)}\n`);
        }
        console.log(`Wrote ${imported.length} item spawns in ${bySquare.size} files to ${outDir}.`);
    }
    process.exit(0);
};

const reasonOf = (exclusion: ItemExclusion): string =>
    exclusion.reason === 'object'
        ? 'an object of the 435 map, shown at some stages of its quest'
        : exclusion.reason === 'id'
          ? 'id is another item, or none, in 435'
          : exclusion.reason === 'floor'
            ? "on a floor the 435 map blocks and the source's does not"
            : exclusion.reason === 'key'
              ? 'no registry key'
              : 'near a hand-placed spawn of the same item';

const summarise = (rows: Row[], imported: number): string => {
    const counts = new Map<string, number>();
    for (const row of rows) {
        const reason = row.exclusion ? reasonOf(row.exclusion) : 'imported';
        counts.set(reason, (counts.get(reason) ?? 0) + 1);
    }
    return [
        `${rows.length} ground item placements; ${imported} imported.`,
        ...[...counts].sort((a, b) => b[1] - a[1]).map(([reason, count]) => `  ${reason}: ${count}`),
    ].join('\n');
};

const provenanceName = (provenance: Provenance | undefined): string =>
    !provenance
        ? 'carried from 2004'
        : provenance.kind === 'carried'
          ? 'carried from 2004'
          : provenance.kind === 'spawn-list'
            ? 'spawn list'
            : provenance.tagged
              ? 'community, tagged'
              : 'community';

/** For review: per map square, where its imported items came from, and everything left out, by reason. */
const reviewReport = (rows: Row[], summary: string, source: string): string => {
    const lines = [
        '# World item spawns: provenance and what was left out',
        '',
        `Generated by \`npm run items:spawns\` from ${source}.`,
        '',
        '```',
        summary,
        '```',
        '',
    ];
    const imported = rows.filter(row => !row.exclusion);
    const kinds = ['carried from 2004', 'spawn list', 'community, tagged', 'community'];
    const totals = new Map(kinds.map(kind => [kind, 0]));
    for (const row of imported) {
        totals.set(provenanceName(row.provenance), (totals.get(provenanceName(row.provenance)) ?? 0) + 1);
    }
    lines.push(
        '## Provenance of the imported items',
        '',
        'Ground item placements are server data, in no cache. "carried from 2004": also in 2004scape\'s map. "spawn list":',
        'the source\'s own spawn-list commits (dated findings, no source per spawn). "community": a content change, "tagged"',
        "when marked as the revision's own.",
        '',
        `Totals: ${kinds.map(kind => `${kind} ${totals.get(kind)}`).join(', ')}.`,
        '',
        `| Square | ${kinds.join(' | ')} | Commits |`,
        `|---|${kinds.map(() => '---').join('|')}|---|`,
    );
    const bySquare = new Map<string, Row[]>();
    for (const row of imported) {
        bySquare.set(row.placement.square, [...(bySquare.get(row.placement.square) ?? []), row]);
    }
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
    const renamed = rows.filter(row => !row.exclusion && row.renamed);
    if (renamed.length) {
        groups.set('imported, renamed by 2006: another name, the same model', renamed);
    }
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
