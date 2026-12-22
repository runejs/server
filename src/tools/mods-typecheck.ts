import { existsSync, readdirSync, statSync } from 'fs';
import { join, resolve } from 'path';
import { DEFAULT_MODS_CACHE_DIR, DEFAULT_MODS_LOCK_PATH, fetchedModDir, readModsLock } from '@engine/mods/sources';
import * as ts from 'typescript';

/**
 * `npm run mods:typecheck`, after `npm run build` has fetched them: checks the hooks of every remote mod in mods.lock.json
 * against the engine's types. The mods of this checkout are in tsconfig.json already; a remote one is compiled without a
 * look at its types, so a change to the engine could break it without a word, until somebody played it.
 */

const ROOT = resolve(__dirname, '..', '..');

const typescriptIn = (dir: string): string[] =>
    readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? typescriptIn(path) : path.endsWith('.ts') ? [path] : [];
    });

/** What the compiler has against the given files, with this checkout's own settings: one line each. */
export const typeErrorsIn = (files: string[]): string[] => {
    const { config } = ts.readConfigFile(join(ROOT, 'tsconfig.json'), ts.sys.readFile);
    const { options } = ts.parseJsonConfigFileContent({ ...config, include: [], files: [] }, ts.sys, ROOT);
    const program = ts.createProgram(files, { ...options, noEmit: true, skipLibCheck: true });
    return files
        .map(file => program.getSourceFile(file)!)
        .flatMap(source => [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)])
        .map(({ file, start, messageText }) => {
            const { line } = file!.getLineAndCharacterOfPosition(start ?? 0);
            return `${file!.fileName}:${line + 1}: ${ts.flattenDiagnosticMessageText(messageText, ' ')}`;
        });
};

if (require.main === module) {
    const { remote, problems } = readModsLock(join(ROOT, DEFAULT_MODS_LOCK_PATH));
    const files: string[] = [];
    for (const [namespace, { commit }] of Object.entries(remote)) {
        const dir = fetchedModDir(join(ROOT, DEFAULT_MODS_CACHE_DIR), namespace, commit!);
        if (!existsSync(dir)) {
            problems.push(`${namespace} is not fetched at ${commit}: run npm run mods:fetch.`);
        } else if (existsSync(join(dir, 'hooks'))) {
            files.push(...typescriptIn(join(dir, 'hooks')));
        }
    }
    problems.push(...typeErrorsIn(files));
    process.stdout.write(
        problems.length ? `Remote mods:\n${problems.join('\n')}\n` : `Remote mods: ${files.length} file(s), no type errors.\n`,
    );
    process.exitCode = problems.length ? 1 : 0;
}
