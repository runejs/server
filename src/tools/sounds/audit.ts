import 'source-map-support/register';
import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';
import { CACHE_KINDS } from '@engine/config/kind-registries';
import { SoundNames } from '@engine/config/sound-names';
import { DEFAULT_MODS_CACHE_DIR, DEFAULT_MODS_LOCK_PATH, fetchedModDir, readModsLock } from '@engine/mods/sources';

/**
 * `npm run sounds:audit [-- --dir <folder>]... [--unnamed]`: every sound effect content names by number, with Jagex's name
 * for it (sound-names.ts), so a reviewer sees what each number is: a door's "gong" 71 shows as iron_door_open. Configs
 * (JSON) are read for numbers under a key with "sound" in its name; hooks and plugins (TypeScript) for the numbers they
 * pass to playSound, playLocationSound and playFightSound or give a *SOUND* constant. Keys (`rs:sound/<name>`, a
 * mod's) are not listed: they say what they are. With --unnamed only the numbers without a name are listed.
 *
 * Nothing is rewritten: content moves to keys as its owners edit it (docs/MODS.md#config).
 */
export interface SoundUse {
    /** Where: a JSON file and the path to the number in it, or a TypeScript file and its line. */
    where: string;
    id: number;
    /** Jagex's name, or why there is none. */
    name: string;
}

const SOUND_KEY = /sound/i;
/** A number beside a sound that says how it plays, not which it is: an ambient sound's distance, a delay. */
const NOT_A_SOUND = /^(distance|min_delay|max_delay|delay|radius|volume|loops|plays|chance|weight)$/;
/** The importer's records of a source's numbers: what it read, not what content names. */
const PROVENANCE = ['imported.json', 'selection.json', 'numbers.json'];

/** The numbers under a "sound" key anywhere in a JSON value, with their paths. */
export const configSoundNumbers = (value: unknown, path = '', underSound = false): { path: string; id: number }[] => {
    if (typeof value === 'number') {
        const key = path.slice(path.lastIndexOf('.') + 1);
        return underSound && Number.isInteger(value) && !NOT_A_SOUND.test(key) ? [{ path, id: value }] : [];
    }
    if (Array.isArray(value)) {
        return value.flatMap((each, index) => configSoundNumbers(each, `${path}[${index}]`, underSound));
    }
    if (value && typeof value === 'object') {
        return Object.entries(value).flatMap(([key, each]) =>
            configSoundNumbers(each, path ? `${path}.${key}` : key, underSound || SOUND_KEY.test(key)),
        );
    }
    return [];
};

const HOOK_PATTERNS = [
    /\bplaySound\(\s*(\d+)/g,
    /\bplayLocationSound\([^;]*?,\s*(\d+)\s*[,)]/g,
    /\bplayFightSound\([^;]*?\],\s*(\d+)/g,
    /\b[A-Z0-9_]*SOUND[A-Z0-9_]*\s*=\s*(\d+)\b/g,
];

/** The literal sound numbers in a TypeScript source, with their lines. */
export const hookSoundNumbers = (source: string): { line: number; id: number }[] =>
    source
        .split('\n')
        .flatMap((text, index) =>
            HOOK_PATTERNS.flatMap(pattern => [...text.matchAll(pattern)].map(match => ({ line: index + 1, id: Number(match[1]) }))),
        );

const nameOf = (names: SoundNames, id: number): string =>
    names.nameOf(id) ?? (id < CACHE_KINDS.sounds.native ? 'UNNAMED (on the review list)' : 'NOT ONE OF THE 435s');

const files = function* (dir: string, extension: string): Generator<string> {
    if (!existsSync(dir)) {
        return;
    }
    for (const entry of readdirSync(dir).sort()) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) {
            if (entry !== 'node_modules' && entry !== 'registry') {
                yield* files(path, extension);
            }
        } else if (entry.endsWith(extension) && !entry.endsWith(`.test${extension}`) && !PROVENANCE.includes(entry)) {
            yield path;
        }
    }
};

/** Every numeric sound in the folders' configs and code. */
export const auditSounds = (dirs: string[], names: SoundNames, root = '.'): SoundUse[] =>
    dirs.flatMap(dir => [
        ...[...files(dir, '.json')].flatMap(file =>
            configSoundNumbers(JSON.parse(readFileSync(file, 'utf8'))).map(({ path, id }) => ({
                where: `${relative(root, file)} ${path}`,
                id,
                name: nameOf(names, id),
            })),
        ),
        ...[...files(dir, '.ts')].flatMap(file =>
            hookSoundNumbers(readFileSync(file, 'utf8')).map(({ line, id }) => ({
                where: `${relative(root, file)}:${line}`,
                id,
                name: nameOf(names, id),
            })),
        ),
    ]);

if (require.main === module) {
    const args = process.argv.slice(2);
    const extra = args.flatMap((arg, at) => (arg === '--dir' ? [args[at + 1]] : []));
    // The game's configs and plugins, local mods, and the mods mods.lock.json pins, as fetched
    const lock = readModsLock(DEFAULT_MODS_LOCK_PATH);
    const fetched = Object.entries(lock.remote).map(([namespace, remote]) => {
        const dir = fetchedModDir(DEFAULT_MODS_CACHE_DIR, namespace, remote.commit);
        return remote.path ? join(dir, remote.path) : dir;
    });
    const dirs = extra.length ? extra : [join('data', 'config'), join('src', 'plugins'), 'mods', ...fetched.filter(dir => existsSync(dir))];
    const uses = auditSounds(dirs, SoundNames.load(join('data', 'config', 'registry', 'sound-names.json')));
    const shown = args.includes('--unnamed') ? uses.filter(use => !/^[a-z0-9_]+$/.test(use.name)) : uses;
    for (const { where, id, name } of shown) {
        console.log(`${String(id).padStart(5)}  ${name.padEnd(36)}  ${where}`);
    }
    console.log(
        `${uses.length} numeric sounds in ${dirs.join(', ')}; ${uses.filter(use => !/^[a-z0-9_]+$/.test(use.name)).length} without a name.`,
    );
}
