import { readFileSync, writeFileSync } from 'fs';
import { join, relative } from 'path';
import type { SharedDropTable } from '@engine/config/drop-tables';
import type { DropTable } from '@engine/config/npc-config';
import { read2004scapeNpcs, readPack, walk } from './npc-combat-import';
import { type ReadDrop, type Stmt, UnreadableScript, parseBody, readDrops, scriptBlocks } from './runescript-drops';

/**
 * `npm run npcs:drops-2004scape -- --2004scape <Server/data/src> [--write]`: gives our NPCs 2004scape's loot, read
 * from its drop scripts ("drop tables/scripts", RuneScript) by {@link readDrops}, matched by id (2004scape's NPC and
 * object ids are ours). Each NPC gets its `drop_table` and a `drop_source` naming the script and what was assumed or
 * left out; the shared tables the scripts call (herbs, gems, the rare drop table) go to data/config/drop-tables.json.
 *
 * Left alone, and reported: an NPC whose own table, or whose preset's, already holds more than a single drop (written
 * by hand), and a script the reader cannot read whole (never written in part). An NPC without a drop script keeps
 * what it has: 2004scape gives it only its `death_drop`, which the combat import wrote.
 *
 * Written as four-space JSON; run `npx biome format --write` on the changed files after.
 */

const DROP_SCRIPTS = join('scripts', 'drop tables', 'scripts');

// The shared tables, by the proc the scripts call them with
const SHARED_TABLES: Record<string, string> = {
    '~randomherb': 'rs:herb_drop_table',
    '~randomjewel': 'rs:gem_drop_table',
    '~ultrarare_getitem': 'rs:rare_drop_table',
    '~megararetable': 'rs:mega_rare_drop_table',
};

/** The gem table's talisman, which the reader knows only as it is above ground: chaos below it (`coordz(coord) > 6400`). */
const byGround = (drop: DropTable): DropTable[] =>
    drop.itemKey === 'rs:nature_talisman'
        ? [
              { ...drop, ground: 'above' },
              { ...drop, itemKey: 'rs:chaos_talisman', ground: 'below' },
          ]
        : [drop];

// The mega-rare table's script sets a variable down its chain and returns it after, which the reader does not
// follow, so its three drops are written here as shared_droptables.rs2 has them, by 2004scape's object names
const MEGA_RARE_SOURCE = '2004scape "drop tables/scripts/shared_droptables.rs2" [proc,megararetable], transcribed by hand';
const MEGA_RARE: ReadDrop[] = [
    { ref: { item: 'rune_spear' }, amount: 1, chance: { hits: 8, of: 128, roll: 1 } },
    { ref: { item: 'dragonshield_a' }, amount: 1, chance: { hits: 4, of: 128, roll: 1 } },
    { ref: { item: 'dragon_spear' }, amount: 1, chance: { hits: 3, of: 128, roll: 1 } },
];

export interface DropImportReport {
    written: string[];
    sharedTables: string[];
    // Our NPCs with drops written by hand, kept
    handWritten: string[];
    // Scripts the reader could not read whole, with why
    unreadable: string[];
    // 2004scape NPCs with a drop script that we do not have
    notOurs: string[];
    // Copies of a scripted NPC (same name and level) given its table, and those whose twins' tables differ
    twins: string[];
    twinsDisagree: string[];
}

export interface DropImportPaths {
    source: string;
    npcsDir: string;
    npcRegistry: string;
    itemRegistry: string;
    dropTables: string;
}

// Written by this import, so a run may write it again
const ours = (source: unknown): boolean =>
    typeof source === 'string' && (source.startsWith('2004scape "') || source.startsWith('as its twin '));
// Kept as it is: a table of more than a single drop that this import did not write, or any table whose drop_source
// another hand or import wrote (a quest's boss marked as its quest's design)
const handWritten = (table: unknown, source: unknown): boolean =>
    typeof source === 'string' ? !ours(source) : Array.isArray(table) && table.length > 1;

export const importNpcDrops = (paths: DropImportPaths, options: { write: boolean }): DropImportReport => {
    const report: DropImportReport = {
        written: [],
        sharedTables: [],
        handWritten: [],
        unreadable: [],
        notOurs: [],
        twins: [],
        twinsDisagree: [],
    };
    const definitions = read2004scapeNpcs(paths.source);
    const npcIds = readPack(join(paths.source, 'pack', 'npc.pack'));
    const objIds = readPack(join(paths.source, 'pack', 'obj.pack'));
    const ourNpcs: Record<string, number> = JSON.parse(readFileSync(paths.npcRegistry, 'utf8')).ids;
    const ourItems: Record<string, number> = JSON.parse(readFileSync(paths.itemRegistry, 'utf8')).ids;
    // An item's key by id: its plain key over a numbered variant's
    const itemKeyById = new Map<number, string>();
    for (const [key, id] of Object.entries(ourItems)) {
        const known = itemKeyById.get(id);
        if (!known || (/:\d+$/.test(known) && !/:\d+$/.test(key))) {
            itemKeyById.set(id, key);
        }
    }

    // The scripts' blocks: handlers, labels and procs
    const handlers: { npc: string; body: string; file: string }[] = [];
    const labels = new Map<string, string>();
    const procs = new Map<string, Stmt[]>();
    for (const file of walk(join(paths.source, DROP_SCRIPTS), '.rs2')) {
        for (const block of scriptBlocks(readFileSync(file, 'utf8'))) {
            const name = relative(join(paths.source, 'scripts'), file);
            if (block.kind === 'ai_queue3') {
                handlers.push({ npc: block.name, body: block.header + block.body, file: name });
            } else if (block.kind === 'label') {
                labels.set(block.name, block.body);
            } else if (block.kind === 'proc' && !SHARED_TABLES[`~${block.name}`]) {
                try {
                    procs.set(`~${block.name}`, parseBody(block.body));
                } catch {
                    // Read only if a handler calls it, and reported then
                }
            }
        }
    }

    const toDrops = (read: ReadDrop[], deathDrop: string | undefined): DropTable[] =>
        read.flatMap(({ ref, amount, amountMax, chance }): DropTable[] => {
            const frequency = chance === 'always' ? 'always' : `${chance.hits}/${chance.of}`;
            const group = chance === 'always' ? undefined : chance.roll === 1 ? 'main' : `roll${chance.roll}`;
            const common = { frequency, amount, ...(amountMax !== undefined ? { amountMax } : {}), ...(group ? { group } : {}) };
            if ('proc' in ref) {
                const table = SHARED_TABLES[ref.proc];
                if (!table) {
                    throw new UnreadableScript(`calls ${ref.proc}, not a shared table`);
                }
                const { amount: _amount, amountMax: _most, ...rest } = common;
                return [{ table, ...rest }];
            }
            const name = 'param' in ref ? (ref.param === 'death_drop' ? (deathDrop ?? 'bones') : undefined) : ref.item;
            if (name === undefined) {
                throw new UnreadableScript(`drops npc_param(${'param' in ref ? ref.param : ''})`);
            }
            if (name === 'null') {
                return [];
            }
            const id = objIds.get(name);
            const itemKey = id === undefined ? undefined : itemKeyById.get(id);
            if (!itemKey) {
                throw new UnreadableScript(`drops ${name}, which we have no item for`);
            }
            return [{ itemKey, ...common }];
        });

    // The shared tables
    const tables: Record<string, SharedDropTable> = {
        'rs:mega_rare_drop_table': { source: MEGA_RARE_SOURCE, drops: toDrops(MEGA_RARE, undefined) },
    };
    const sharedSource = join(paths.source, DROP_SCRIPTS, 'shared_droptables.rs2');
    for (const block of scriptBlocks(readFileSync(sharedSource, 'utf8'))) {
        const table = SHARED_TABLES[`~${block.name}`];
        if (block.kind !== 'proc' || !table || tables[table]) {
            continue;
        }
        const read = readDrops(parseBody(block.body), { npcType: '', procs });
        tables[table] = {
            source: [`2004scape "drop tables/scripts/shared_droptables.rs2" [proc,${block.name}]`, 'members', ...read.notes].join('; '),
            drops: toDrops(read.drops, undefined).flatMap(byGround),
        };
    }
    report.sharedTables = Object.keys(tables);

    // Each handler, for each NPC it is for (one by name, or a category's by `_name`)
    const tablesById = new Map<number, { drops: DropTable[]; source: string }>();
    for (const handler of handlers) {
        const ids = handler.npc.startsWith('_')
            ? [...definitions.entries()].filter(([, definition]) => definition.props.category === handler.npc.slice(1)).map(([id]) => id)
            : [npcIds.get(handler.npc)].filter((id): id is number => id !== undefined);
        for (const id of ids) {
            const definition = definitions.get(id);
            const npcType = definition?.debugName ?? handler.npc;
            try {
                let body = parseBody(handler.body);
                let where = `[ai_queue3,${handler.npc}]`;
                const [first] = body;
                if (first?.kind === 'jump') {
                    const label = labels.get(first.label);
                    if (label === undefined) {
                        throw new UnreadableScript(`jumps to a label ${first.label} not among the drop scripts`);
                    }
                    body = parseBody(label);
                    where += ` → [label,${first.label}]`;
                }
                const read = readDrops(body, { npcType, procs });
                const drops = toDrops(read.drops, definition?.params.death_drop);
                tablesById.set(id, {
                    drops,
                    source: [`2004scape "${handler.file}" ${where}`, 'members', ...read.notes].join('; '),
                });
            } catch (error) {
                if (!(error instanceof UnreadableScript)) {
                    throw error;
                }
                report.unreadable.push(`${npcType} (${handler.file}): ${error.message}`);
            }
        }
    }

    // Written onto our NPCs by id
    const presets: Record<string, Record<string, unknown>> = {};
    const files = walk(paths.npcsDir, '.json').map(file => ({
        file,
        entries: JSON.parse(readFileSync(file, 'utf8')) as Record<string, Record<string, unknown>>,
    }));
    for (const { entries } of files) {
        Object.assign(presets, entries.presets ?? {});
    }
    const presetTable = (entry: Record<string, unknown>): unknown => {
        const extensions = entry.extends === undefined ? [] : Array.isArray(entry.extends) ? entry.extends : [entry.extends];
        for (const key of [...(extensions as string[])].reverse()) {
            const preset = presets[key];
            if (preset?.drop_table) return preset.drop_table;
            if (preset) {
                const deeper = presetTable(preset);
                if (deeper) return deeper;
            }
        }
        return undefined;
    };
    // Every NPC and variation (`key:suffix`) as a candidate: what its config resolves to for its name, level and
    // table (a variation takes its parent's table unless it has its own)
    interface Candidate {
        key: string;
        file: string;
        target: Record<string, unknown>;
        table: unknown;
        name?: string;
        level?: number;
        fights: boolean;
    }
    const candidates: Candidate[] = files.flatMap(({ file, entries }) =>
        Object.entries(entries).flatMap(([key, entry]) => {
            if (key === 'presets' || !entry) return [];
            const cache = (entry.cache ?? {}) as { name?: string; combat_level?: number };
            const inherited = entry.drop_table ?? presetTable(entry);
            const fights = Boolean(entry.combat || entry.killable || entry.extends);
            return [
                { key, file, target: entry, table: inherited, name: cache.name, level: cache.combat_level, fights },
                ...((entry.variations as (Record<string, unknown> & { suffix: string | number })[] | undefined) ?? []).map(variation => {
                    const own = (variation.cache ?? {}) as { name?: string; combat_level?: number };
                    return {
                        key: `${key}:${variation.suffix}`,
                        file,
                        target: variation,
                        table: variation.drop_table ?? (variation.extends ? presetTable(variation) : undefined) ?? inherited,
                        name: own.name ?? cache.name,
                        level: own.combat_level ?? cache.combat_level,
                        fights: fights || Boolean(variation.combat || variation.killable),
                    };
                }),
            ];
        }),
    );
    const changed = new Set<string>();
    const give = (candidate: Candidate, drops: DropTable[], source: string) => {
        candidate.target.drop_table = drops;
        candidate.target.drop_source = source;
        report.written.push(candidate.key);
        changed.add(candidate.file);
    };

    // By id, from the scripts
    const used = new Set<number>();
    for (const candidate of candidates) {
        const id = ourNpcs[candidate.key];
        const found = id === undefined ? undefined : tablesById.get(id);
        if (!found) continue;
        used.add(id);
        if (handWritten(candidate.table, candidate.target.drop_source)) {
            report.handWritten.push(`${candidate.key} (${relative(paths.npcsDir, candidate.file)})`);
            continue;
        }
        give(candidate, found.drops, found.source);
    }
    for (const id of tablesById.keys()) {
        if (!used.has(id)) {
            report.notOurs.push(`${definitions.get(id)?.debugName ?? id} (${id})`);
        }
    }

    // Then a copy of an NPC with a script (a later id of the same name and level, as a goblin's area variants), given
    // its twin's table when all its twins have the same one
    const twins = new Map<string, { keys: string[]; tables: Set<string> }>();
    for (const candidate of candidates) {
        const source = candidate.target.drop_source;
        if (!ours(source) || (source as string).startsWith('as its twin ') || !candidate.name) continue;
        const match = `${candidate.name.toLowerCase()}|${candidate.level}`;
        const known = twins.get(match) ?? { keys: [], tables: new Set<string>() };
        known.keys.push(candidate.key);
        known.tables.add(JSON.stringify({ drops: candidate.target.drop_table, source }));
        twins.set(match, known);
    }
    for (const candidate of candidates) {
        const written = candidate.target.drop_source;
        if (!candidate.fights || !candidate.name || (typeof written === 'string' && !written.startsWith('as its twin '))) continue;
        if (handWritten(candidate.table, written)) continue;
        const twin = twins.get(`${candidate.name.toLowerCase()}|${candidate.level}`);
        if (!twin) continue;
        if (twin.tables.size !== 1) {
            report.twinsDisagree.push(`${candidate.key} (${candidate.name} ${candidate.level}: ${twin.keys.join(', ')})`);
            continue;
        }
        const theirs = JSON.parse([...twin.tables][0]) as { drops: DropTable[]; source: string };
        give(candidate, theirs.drops, `as its twin ${twin.keys[0]} (same name and level): ${theirs.source}`);
        report.twins.push(candidate.key);
    }

    if (options.write) {
        for (const { file, entries } of files) {
            if (changed.has(file)) writeFileSync(file, `${JSON.stringify(entries, null, 4)}\n`);
        }
    }
    if (options.write) {
        writeFileSync(paths.dropTables, `${JSON.stringify({ tables }, null, 4)}\n`);
    }
    return report;
};

if (require.main === module) {
    const argument = (flag: string): string | undefined => {
        const index = process.argv.indexOf(flag);
        return index >= 0 ? process.argv[index + 1] : undefined;
    };
    const source = argument('--2004scape');
    if (!source) {
        process.stderr.write('Usage: npcs:drops-2004scape -- --2004scape <Server/data/src> [--write]\n');
        process.exit(1);
    }
    const report = importNpcDrops(
        {
            source,
            npcsDir: join('data', 'config', 'npcs'),
            npcRegistry: join('data', 'config', 'npc-registry.json'),
            itemRegistry: join('data', 'config', 'item-registry.json'),
            dropTables: join('data', 'config', 'drop-tables.json'),
        },
        { write: process.argv.includes('--write') },
    );
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}
