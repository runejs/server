import { join } from 'path';
import ts from 'typescript';
import { readTalks } from './read';

/**
 * `npm run speakers:check [-- --unread]`, after `npm run build`: whether everybody who speaks in a talk is entered for it (read.ts). Prints who
 * is not, and exits 1. `clicks:check` finds what nothing answers to; this goes into the answers. It reads the sources where it is run and
 * starts no game: some five seconds.
 *
 * What it cannot follow it counts, and names with --unread: a line that no talk was seen to lead to has not been checked. It takes every way a
 * condition may go, so somebody who is entered only at times is held to be there.
 */
const root = process.cwd();
const { config } = ts.readConfigFile(join(root, 'tsconfig.json'), ts.sys.readFile);
const { fileNames, options } = ts.parseJsonConfigFileContent(config, ts.sys, root);
const OURS = /^(src\/plugins|mods)\//;
const isOurs = (file: string): boolean => OURS.test(file.slice(root.length + 1)) && !file.endsWith('.test.ts');

const program = ts.createProgram(fileNames.filter(isOurs), options);
const files = program.getSourceFiles().filter(({ fileName, isDeclarationFile }) => !isDeclarationFile && isOurs(fileName));
const { talks, lines, faults, unread } = readTalks(program, files, root);

for (const { speaker, line, talk, entered } of faults) {
    console.log(`${line}: "${speaker}" speaks, and nobody is entered for them at ${talk} (${entered.join(', ') || 'nobody'})`);
}
console.log(
    `${talks} talks, ${lines} lines of others than the player checked, ${faults.length} said by nobody, ${unread.length} not followed`,
);
if (process.argv.includes('--unread')) {
    unread.forEach(line => console.log(`not followed: ${line}`));
}
process.exit(faults.length === 0 ? 0 : 1);
