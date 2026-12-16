import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import { dirname, join, relative, resolve } from 'path';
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

export const buildModHooks = (modsDir: string, distDir: string): string[] => {
    const swcrc = JSON.parse(readFileSync(join(ROOT, '.swcrc'), 'utf8'));
    const options = { ...swcrc, swcrc: false, sourceMaps: false, jsc: { ...swcrc.jsc, baseUrl: resolve(distDir) } };
    delete options.$schema;
    delete options.exclude;
    const written: string[] = [];
    if (!existsSync(modsDir)) {
        return written;
    }
    for (const namespace of readdirSync(modsDir).sort()) {
        const hooks = join(modsDir, namespace, 'hooks');
        if (!existsSync(hooks)) {
            continue;
        }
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
    }
    return written;
};

if (require.main === module) {
    const modsDir = process.argv[2] ?? join(ROOT, 'mods');
    const written = buildModHooks(modsDir, join(ROOT, 'dist'));
    process.stdout.write(`Compiled ${written.length} mod hook file(s) from ${modsDir}.\n`);
}
