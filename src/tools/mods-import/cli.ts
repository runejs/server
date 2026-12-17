import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';
import { dirname, join, relative, resolve } from 'path';
import { Js5Store } from '@engine/cache/js5';
import { IMPORT_KINDS, type ImportKind, type ImportResult, type Selection, importJson, importSelection } from './importer';
import { reportImport } from './report';
import { SourceCache } from './source';

/**
 * `npm run mods:import -- --source <dir> --namespace gwd --select selection.json [--write]` (docs/MODS.md#the-importer):
 * imports a selection from another cache into a mod folder. Without `--write` it only prints the report; with
 * `--check` it says whether the mod's files are what a re-import writes, byte for byte (decision 6). `<dir>` holds
 * the source as OpenRS2 gives it, `disk/cache/` (disk.zip unpacked) and `keys.json`; `--source-name` says what it is
 * for provenance (default `openrs2:<the folder's number>`). The mod is `mods/<namespace>` unless `--mod-dir` names
 * its folder (a clone of the mod's own repository) or `--mods` another folder of mods.
 */

/** What the importer writes in a mod, and so replaces on a re-import; anything else in the mod is left alone. */
const IMPORTED_CACHE_DIRS = ['models', 'frames', 'framemaps', 'sequences', 'varbits', 'varps', 'spotanims', 'maps'];
const IMPORTED_CONFIGS = ['npcs', 'objects', 'items'];

export interface ImportOptions {
    sourceDir: string;
    sourceName: string;
    namespace: string;
    selection: Selection;
    modsDir: string;
    /** The mod's own folder, wherever it is (a clone of its repository): `<modsDir>/<namespace>` when unset. */
    modDir?: string;
    dataDir: string;
    /** The game's own cache, that "ours" is judged against. */
    cacheDir: string;
    /** Write even when the mod was imported from different source bytes before. */
    force?: boolean;
}

/** The provenance written beside the import (imported.json): the source, the selection, and every key's number. */
const provenance = (result: ImportResult, source: SourceCache, options: ImportOptions) => ({
    source: { name: options.sourceName, data_sha256: source.dataSha256, keys_sha256: source.keysSha256 },
    selection: options.selection,
    imported: Object.fromEntries(
        IMPORT_KINDS.filter(kind => result.things[kind].length).map(kind => [
            kind,
            Object.fromEntries(result.things[kind].map(({ slug, source: number }) => [`${result.namespace}:${slug}`, number])),
        ]),
    ),
    shared: Object.fromEntries(IMPORT_KINDS.filter(kind => result.shared[kind].length).map(kind => [kind, result.shared[kind]])),
    dropped: Object.fromEntries(Object.entries(result.dropped).map(([key, opcodes]) => [key, opcodes.map(({ opcode }) => opcode)])),
});

/**
 * What differs between a re-import and the mod as it is: files it would write differently or that are missing, and
 * importer files the mod has that it would not write. Empty when the committed import is reproduced byte for byte.
 */
/** Whether the mod's manifest lacks a requirement the import needs (the newer sequence format). */
const missingRequirement = (manifestPath: string, result: ImportResult): boolean =>
    result.requires.sequence_format !== undefined &&
    JSON.parse(readFileSync(manifestPath, 'utf8')).requires?.sequence_format !== result.requires.sequence_format;

export const checkImport = (modDir: string, files: Map<string, Buffer>, result?: ImportResult): string[] => {
    const differing = [...files]
        .filter(([path, bytes]) => !existsSync(join(modDir, path)) || !readFileSync(join(modDir, path)).equals(bytes))
        .map(([path]) => `differs or is missing: ${path}`);
    const extra: string[] = [];
    const walk = (dir: string) => {
        if (!existsSync(dir)) return;
        for (const name of readdirSync(dir).sort()) {
            const path = join(dir, name);
            if (statSync(path).isDirectory()) {
                walk(path);
            } else if (!files.has(relative(modDir, path))) {
                extra.push(`not from the import: ${relative(modDir, path)}`);
            }
        }
    };
    for (const dir of IMPORTED_CACHE_DIRS) walk(join(modDir, 'cache', dir));
    const manifest = join(modDir, 'mod.json');
    const requirement =
        result && existsSync(manifest) && missingRequirement(manifest, result)
            ? [`mod.json does not require what the import needs: ${JSON.stringify(result.requires)}`]
            : [];
    return [...differing, ...extra, ...requirement];
};

/** The slugs a previous import gave each source number, by kind, from its imported.json; none without one. */
const previousSlugs = (path: string, namespace: string): Partial<Record<ImportKind, Map<number, string>>> => {
    if (!existsSync(path)) {
        return {};
    }
    const imported: Record<string, Record<string, number>> = JSON.parse(readFileSync(path, 'utf8')).imported ?? {};
    return Object.fromEntries(
        Object.entries(imported).map(([kind, keys]) => [
            kind,
            new Map(Object.entries(keys).map(([key, number]) => [number, key.slice(namespace.length + 1)])),
        ]),
    );
};

/** Runs the import: the report always, the files only when `write`. */
export const runImport = (
    options: ImportOptions,
    write: boolean,
): { result: ImportResult; report: string[]; files: Map<string, Buffer> } => {
    const source = new SourceCache(join(options.sourceDir, 'disk', 'cache'), join(options.sourceDir, 'keys.json'), options.sourceName);
    const registryIds = (file: string) => {
        const ids: Record<string, number> = JSON.parse(readFileSync(join(options.dataDir, 'config', file), 'utf8')).ids;
        const byId = new Map(Object.entries(ids).map(([key, id]) => [id, key]));
        return (id: number) => byId.get(id);
    };
    const modDir = modFolder(options);
    const result = importSelection(
        source,
        Js5Store.open(options.cacheDir),
        options.namespace,
        options.selection,
        { npcs: registryIds('npc-registry.json'), items: registryIds('item-registry.json') },
        previousSlugs(join(modDir, 'imported.json'), options.namespace),
    );
    const report = reportImport(result, options.dataDir);
    const files = new Map(result.files);
    const imported = provenance(result, source, options);
    files.set('imported.json', importJson(imported));

    const previous = join(modDir, 'imported.json');
    if (existsSync(previous) && !options.force) {
        const before = JSON.parse(readFileSync(previous, 'utf8')).source;
        if (before.data_sha256 !== imported.source.data_sha256 || before.keys_sha256 !== imported.source.keys_sha256) {
            throw new Error(`${options.namespace} was imported from other source bytes (${before.name}); --force to replace it.`);
        }
    }
    // numbers.json keeps what the mod numbers itself (its songs, say); the importer's kinds are its own
    const numbersPath = join(modDir, 'cache', 'numbers.json');
    if (existsSync(numbersPath)) {
        const mine = JSON.parse(readFileSync(numbersPath, 'utf8'));
        const theirs = JSON.parse(files.get('cache/numbers.json')!.toString());
        const kept = Object.fromEntries(Object.entries(mine).filter(([kind]) => !(IMPORT_KINDS as string[]).includes(kind)));
        files.set('cache/numbers.json', importJson({ ...kept, ...theirs }));
    }

    if (write) {
        for (const dir of IMPORTED_CACHE_DIRS) rmSync(join(modDir, 'cache', dir), { recursive: true, force: true });
        for (const kind of IMPORTED_CONFIGS) rmSync(join(modDir, 'config', kind, 'imported.json'), { force: true });
        for (const path of [...files.keys()].sort()) {
            mkdirSync(dirname(join(modDir, path)), { recursive: true });
            writeFileSync(join(modDir, path), files.get(path)!);
        }
        const manifestPath = join(modDir, 'mod.json');
        if (!existsSync(manifestPath)) {
            writeFileSync(
                manifestPath,
                importJson({
                    namespace: options.namespace,
                    description: `Imported from ${options.sourceName}`,
                    version: '0.1.0',
                    includes: { configs: true, hooks: false, cache: true },
                    ...(Object.keys(result.requires).length ? { requires: result.requires } : {}),
                }),
            );
        } else if (missingRequirement(manifestPath, result)) {
            const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
            writeFileSync(manifestPath, importJson({ ...manifest, requires: { ...manifest.requires, ...result.requires } }));
        }
    }
    return { result, report: report.lines, files };
};

/** The folder the import writes and checks. */
export const modFolder = (options: Pick<ImportOptions, 'modsDir' | 'modDir' | 'namespace'>): string =>
    options.modDir ?? join(options.modsDir, options.namespace);

const argument = (args: string[], name: string): string | undefined => {
    const at = args.indexOf(`--${name}`);
    return at >= 0 ? args[at + 1] : undefined;
};

if (require.main === module) {
    const args = process.argv.slice(2);
    const sourceDir = argument(args, 'source');
    const namespace = argument(args, 'namespace');
    const select = argument(args, 'select');
    if (!sourceDir || !namespace || !select) {
        console.error(
            'Usage: npm run mods:import -- --source <dir> --namespace <ns> --select <selection.json> [--mod-dir <dir> | --mods <dir>] [--write] [--check] [--force]',
        );
        process.exit(2);
    }
    const root = resolve(__dirname, '..', '..', '..');
    try {
        const { report, files, result } = runImport(
            {
                sourceDir: resolve(sourceDir),
                sourceName: argument(args, 'source-name') ?? `openrs2:${/(\d+)\/?$/.exec(sourceDir)?.[1] ?? 'unknown'}`,
                namespace,
                selection: JSON.parse(readFileSync(select, 'utf8')),
                modsDir: resolve(argument(args, 'mods') ?? join(root, 'mods')),
                ...(argument(args, 'mod-dir') ? { modDir: resolve(argument(args, 'mod-dir')!) } : {}),
                dataDir: resolve(argument(args, 'data') ?? join(root, 'data')),
                cacheDir: resolve(argument(args, 'cache') ?? join(root, 'cache')),
                force: args.includes('--force'),
            },
            args.includes('--write'),
        );
        console.log(report.join('\n'));
        const modDir = modFolder({
            modsDir: resolve(argument(args, 'mods') ?? join(root, 'mods')),
            modDir: argument(args, 'mod-dir') ? resolve(argument(args, 'mod-dir')!) : undefined,
            namespace,
        });
        // Inside the checkout as a relative path (mods/gwd), elsewhere (a clone of the mod's repository) in full
        const inside = relative(process.cwd(), modDir);
        const shown = inside.startsWith('..') ? modDir : inside || '.';
        if (args.includes('--check')) {
            const problems = checkImport(modDir, files, result);
            console.log(problems.length ? problems.join('\n') : `${shown} is what the import writes, byte for byte.`);
            process.exit(problems.length ? 1 : 0);
        }
        console.log(args.includes('--write') ? `Written to ${shown}.` : 'Nothing written: --write to write it.');
    } catch (error) {
        console.error((error as Error).message);
        process.exit(1);
    }
}
