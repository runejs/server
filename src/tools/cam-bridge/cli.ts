import { execFileSync } from 'child_process';
import { readFileSync, readdirSync, statSync } from 'fs';
import { basename, dirname, join, relative } from 'path';
import type { Tile } from '@engine/world/actor/player/cutscene/schema';
import { convertAll, convertBlock, renderSkeleton } from './convert';

/**
 * The camera bridge: a RuneScript block's camera work as the start of one of our cutscenes.
 *
 *   npm run cam-bridge -- <script.rs2> <block> [--from x,y,level] [--loc x,y,level]
 *       the block (a label's name, or `trigger,name`) as a cutscene skeleton; `--from` is where the player stands as it
 *       starts (the script's `coord`), `--loc` the object it is about (`loc_coord`), for calls placed by them
 *   npm run cam-bridge -- --all <scripts dir>      every block that moves the camera, as a report
 *
 * Scripts are read from a clone (Lost City's content, 2004scape's): the skeleton names the file and the last commit
 * that touched it, and says whether its history has Lost City's "(377)" tag for work done for that revision rather
 * than carried over from 2004.
 */
const usage = 'npm run cam-bridge -- <script.rs2> <block> [--from x,y,level] [--loc x,y,level] | --all <scripts dir>';

const git = (file: string, args: string[]): string => {
    try {
        return execFileSync('git', ['-C', dirname(file), ...args, '--', basename(file)], { encoding: 'utf8' }).trim();
    } catch {
        return '';
    }
};

/** The file as its clone names it: the clone's folder and the path within it (content-377/scripts/...). */
const named = (file: string): string => {
    const root = git(file, ['rev-parse', '--show-toplevel']).split('\n')[0];
    return root ? join(basename(root), relative(root, file)) : basename(file);
};

const provenance = (file: string): string[] => {
    const last = git(file, ['log', '-1', '--format=%h %ad %s', '--date=short']);
    const tagged = git(file, ['log', '--format=%h %s'])
        .split('\n')
        .filter(line => line.includes('(377)'));
    return [
        `From ${named(file)}`,
        last ? `last changed ${last}` : 'not in a git clone: no history',
        tagged.length > 0 ? `377 work: ${tagged[0]}` : 'no "(377)" commit: carried over from 2004, or a later fix',
    ];
};

const scripts = (dir: string): string[] =>
    readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? scripts(path) : name.endsWith('.rs2') ? [path] : [];
    });

/** `x,y` or `x,y,level`. */
const tileArg = (text: string | undefined): Tile | undefined => {
    if (!text) {
        return undefined;
    }
    const [x, y, level = 0] = text.split(',').map(Number);
    if (![x, y, level].every(Number.isInteger)) {
        throw new Error(`${text} is not a tile: x,y or x,y,level`);
    }
    return { x, y, level };
};

const option = (args: string[], name: string): string | undefined => {
    const index = args.indexOf(name);
    return index === -1 ? undefined : args[index + 1];
};

const one = (file: string, name: string, args: string[]): void => {
    const conversion = convertBlock(readFileSync(file, 'utf8'), name, {
        player: tileArg(option(args, '--from')),
        loc: tileArg(option(args, '--loc')),
    });
    if (!conversion) {
        console.error(`No block ${name} in ${file}`);
        process.exitCode = 1;
        return;
    }
    console.log(renderSkeleton(conversion, provenance(file)));
};

const all = (dir: string): void => {
    console.log('| Script | Block | Ticks | Camera calls | Unresolved |');
    console.log('|---|---|---|---|---|');
    let calls = 0;
    let unresolved = 0;
    for (const file of scripts(dir)) {
        const source = readFileSync(file, 'utf8');
        // Each block by its trigger and name: two blocks can share a name (label,x and walktrigger,x)
        for (const conversion of convertAll(source)) {
            const camera = conversion.entries.filter(entry => entry.kind === 'camera').length;
            calls += camera;
            unresolved += conversion.unresolved.length;
            const missing = conversion.unresolved.map(line => `\`${line}\``).join('<br>');
            // A block with a wait the bridge could not count runs longer than it says
            const ticks = conversion.short === null ? `${conversion.length}` : `${conversion.length}+`;
            const header = /^\[([^\]]+)\]/.exec(conversion.block)?.[1] ?? conversion.block;
            console.log(`| ${relative(dir, file)} | ${header} | ${ticks} | ${camera} | ${missing} |`);
        }
    }
    console.log(
        `\n${calls} camera calls laid out; ${unresolved} lines for the porter to work out (a coordinate or a wait only the running game knows, or a condition). "+" marks a block longer than its count.`,
    );
};

const args = process.argv.slice(2);
const [first, second] = args;
if (first === '--all' && second) {
    all(second);
} else if (first && second) {
    one(first, second, args.slice(2));
} else {
    console.error(usage);
    process.exitCode = 1;
}
