import 'source-map-support/register';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import { basename, join } from 'path';
import { Js5Store } from '@engine/cache/js5';
import { buildSoundNames } from '@engine/config/sound-names';

/**
 * `npm run sounds:names -- --gamevals <sound.txt> --lost-city <content-377> [--cache cache] [--write]`: Jagex's names for
 * the 435's sound effects, from gamevals' sound list (rune-js-research's research/gamevals-*, `<id>\t<name>`) checked
 * against Lost City 377's synth files by their bytes (sound-names.ts). Prints the counts and the review list; with
 * --write, writes data/config/registry/sound-names.json.
 */
const SOUND_ARCHIVE = 4;
const OUT = join('data', 'config', 'registry', 'sound-names.json');

const option = (args: string[], name: string): string | undefined => {
    const at = args.indexOf(name);
    return at >= 0 ? args[at + 1] : undefined;
};

const synthFiles = function* (dir: string): Generator<{ name: string; bytes: Buffer }> {
    for (const entry of readdirSync(dir).sort()) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) {
            yield* synthFiles(path);
        } else if (entry.endsWith('.synth')) {
            yield { name: basename(entry, '.synth'), bytes: readFileSync(path) };
        }
    }
};

const main = (args: string[]): void => {
    const gamevalsPath = option(args, '--gamevals');
    const lostCity = option(args, '--lost-city');
    if (!gamevalsPath || !lostCity) {
        console.error('Usage: npm run sounds:names -- --gamevals <sound.txt> --lost-city <content-377> [--cache cache] [--write]');
        process.exit(2);
    }
    const store = Js5Store.open(option(args, '--cache') ?? 'cache');
    const ours = new Map(
        [...store.referenceTable(SOUND_ARCHIVE).groups.keys()].map(id => [id, store.groupFiles(SOUND_ARCHIVE, id).get(0)!] as const),
    );
    const gamevals = new Map(
        readFileSync(gamevalsPath, 'utf8')
            .split('\n')
            .map(line => line.split('\t'))
            .filter(([id, name]) => /^\d+$/.test(id ?? '') && name)
            .map(([id, name]) => [Number(id), name.trim()] as const),
    );
    const { counts, ...file } = buildSoundNames(ours, gamevals, synthFiles(join(lostCity, 'synth')));
    console.log(
        `${ours.size} sounds: ${counts.both} named by both, ${counts.gamevals} by gamevals alone, ${counts.review} to review, ${counts.unkeyable} whose name no key can spell, ${counts.none} unnamed.`,
    );
    for (const { id, gamevals: name, lost_city } of file.review) {
        console.log(`  review ${id}: gamevals ${name ?? '(none)'}, Lost City ${lost_city.join(', ') || '(none)'}`);
    }
    if (args.includes('--write')) {
        writeFileSync(OUT, `${JSON.stringify(file, null, 4)}\n`);
        console.log(`Written to ${OUT}.`);
    }
};

main(process.argv.slice(2));
