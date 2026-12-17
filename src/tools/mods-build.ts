import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import { dirname, join, relative, resolve } from 'path';
import { DEFAULT_MODS_CACHE_DIR, DEFAULT_MODS_LOCK_PATH, locateMods, parseModsConfig, readModsLock } from '@engine/mods/sources';
import { transformSync } from '@swc/core';

/**
 * `npm run build:mods` (and the end of `npm run build`): compiles every mod's hooks, `mods/<namespace>/hooks/**.ts`,
 * to `dist/mods/<namespace>/hooks/**.js`, where the server loads them from.
 *
 * The server's own build rewrites `@engine/…` imports to paths relative to the source file; a mod's sources are
 * outside `src`, so its hooks are compiled as if they already sat where their output goes, beside the compiled
 * engine in `dist`, and their imports resolve there.
 */

const ROOT = resolve(__dirname, '..', '..');

const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : [];
    });

const compilerOptions = (distDir: string) => {
    const swcrc = JSON.parse(readFileSync(join(ROOT, '.swcrc'), 'utf8'));
    const options = { ...swcrc, swcrc: false, sourceMaps: false, jsc: { ...swcrc.jsc, baseUrl: resolve(distDir) } };
    delete options.$schema;
    delete options.exclude;
    return options;
};

/** Compiles one mod's hooks, from the mod's folder wherever it is (a fetched checkout too), into `dist/mods/<ns>`. */
export const buildHooksOf = (namespace: string, modDir: string, distDir: string): string[] => {
    const hooks = join(modDir, 'hooks');
    if (!existsSync(hooks)) {
        return [];
    }
    const options = compilerOptions(distDir);
    const written: string[] = [];
    for (const source of walk(hooks)) {
        const output = resolve(distDir, 'mods', namespace, 'hooks', relative(hooks, source).replace(/\.ts$/, '.js'));
        const { code } = transformSync(readFileSync(source, 'utf8'), {
            ...options,
            filename: output.replace(/\.js$/, '.ts'),
            sourceFileName: resolve(source),
        });
        mkdirSync(dirname(output), { recursive: true });
        writeFileSync(output, code);
        written.push(output);
    }
    return written;
};

/** Compiles the hooks of every mod folder in `modsDir`, and of each remote mod's folder in `remote` (by namespace). */
export const buildModHooks = (modsDir: string, distDir: string, remote: Record<string, string> = {}): string[] => {
    const local = existsSync(modsDir) ? readdirSync(modsDir).filter(name => statSync(join(modsDir, name)).isDirectory()) : [];
    const written: string[] = [];
    for (const namespace of local.sort()) {
        if (!(namespace in remote)) {
            written.push(...buildHooksOf(namespace, join(modsDir, namespace), distDir));
        }
    }
    for (const namespace of Object.keys(remote).sort()) {
        written.push(...buildHooksOf(namespace, remote[namespace], distDir));
    }
    return written;
};

/**
 * The fetched folders of the remote mods a server config names (docs/MODS.md#remote-mods), for their hooks; none when there
 * is no config. A remote mod that is not fetched stops the build, saying how to fetch it.
 */
const remoteModsOf = (configPath: string, modsDir: string): Record<string, string> => {
    const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {};
    const lock = readModsLock(config.modsLockPath ?? join(ROOT, DEFAULT_MODS_LOCK_PATH));
    const located = locateMods(
        parseModsConfig(config.mods, lock.remote),
        modsDir,
        config.modsCacheDir || join(ROOT, DEFAULT_MODS_CACHE_DIR),
    );
    const problems = [...lock.problems, ...located.problems];
    if (problems.length) {
        throw new Error(`The mods' hooks cannot be built:\n- ${problems.join('\n- ')}`);
    }
    for (const { namespace, why } of located.leftOut) {
        process.stdout.write(`The mod ${namespace} is left out: ${why}.\n`);
    }
    return located.dirs;
};

if (require.main === module) {
    const modsDir = process.argv[2] ?? join(ROOT, 'mods');
    const remote = remoteModsOf(join(ROOT, 'config', 'server-config.json'), modsDir);
    const written = buildModHooks(modsDir, join(ROOT, 'dist'), remote);
    const fetched = Object.keys(remote).length ? ` and ${Object.keys(remote).length} fetched mod(s)` : '';
    process.stdout.write(`Compiled ${written.length} mod hook file(s) from ${modsDir}${fetched}.\n`);
}
