import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, relative } from 'path';
import { decodeSequenceFile } from '@engine/cache/sequence-codec';
import { soundFileProblem } from '@engine/cache/sound-codec';
import { checkImport, runImport } from './cli';
import { slugOf } from './importer';

const sourceDir = process.env.RUNEJS_IMPORT_SOURCE;
const describeWithSource = sourceDir ? describe : describe.skip;

describe('import naming', () => {
    it('makes a slug of a name, and none of an empty one or "null"', () => {
        expect(slugOf('General Graardor')).toBe('general_graardor');
        expect(slugOf("Sergeant Strongstack's  axe!")).toBe('sergeant_strongstack_s_axe');
        expect(slugOf('null')).toBeNull();
        expect(slugOf('')).toBeNull();
        expect(slugOf(null)).toBeNull();
    });
});

describeWithSource('the importer, from OSRS 26', () => {
    const selection = { squares: ['44_83'], npcs: [6458] };
    const tree = (dir: string): Map<string, Buffer> => {
        const files = new Map<string, Buffer>();
        const walk = (at: string) => {
            for (const name of readdirSync(at).sort()) {
                const path = join(at, name);
                statSync(path).isDirectory() ? walk(path) : files.set(relative(dir, path), readFileSync(path));
            }
        };
        walk(dir);
        return files;
    };
    const options = (modsDir: string) => ({
        sourceDir: sourceDir!,
        sourceName: 'openrs2:352',
        namespace: 'gwd',
        selection,
        modsDir,
        dataDir: 'data',
        cacheDir: 'cache',
    });

    it('writes the same bytes every time, and its sequences decode in the newer format', () => {
        const first = mkdtempSync(join(tmpdir(), 'import-a-'));
        const second = mkdtempSync(join(tmpdir(), 'import-b-'));
        try {
            runImport(options(first), true);
            runImport(options(second), true);
            // and once more over the first, as a re-import does
            runImport(options(first), true);
            const a = tree(first);
            const b = tree(second);
            expect([...a.keys()]).toEqual([...b.keys()]);
            expect([...a].filter(([path, bytes]) => !b.get(path)!.equals(bytes)).map(([path]) => path)).toEqual([]);
            const sequences = [...a].filter(([path]) => path.startsWith('gwd/cache/sequences/'));
            expect(sequences.length).toBeGreaterThan(0);
            for (const [, file] of sequences) {
                decodeSequenceFile(0, file, 'newer');
            }
            const provenance = JSON.parse(a.get('gwd/imported.json')!.toString());
            expect(provenance.source.name).toBe('openrs2:352');
            expect(provenance.imported.npcs).toEqual({ 'gwd:general_graardor': 6458 });
        } finally {
            rmSync(first, { recursive: true, force: true });
            rmSync(second, { recursive: true, force: true });
        }
    }, 120_000);

    it("brings a sound none of ours is: a frame sound's, named after its sequence, and the selection's, named by it", () => {
        const dir = mkdtempSync(join(tmpdir(), 'import-sounds-'));
        try {
            // Graardor's attack carries frame sound 3843; 3838 is his swing as captured, which nothing in the cache names
            runImport(
                { ...options(dir), selection: { sequences: { general_graardor_attack: 7018 }, sounds: { general_graardor_swing: 3838 } } },
                true,
            );
            const files = tree(dir);
            const numbers = JSON.parse(files.get('gwd/cache/numbers.json')!.toString('utf8'));
            expect(numbers.sounds).toEqual({ general_graardor_swing: 3838, general_graardor_attack: 3843 });
            for (const slug of Object.keys(numbers.sounds)) {
                expect(soundFileProblem(files.get(`gwd/cache/sounds/${slug}.dat`)!)).toBeNull();
            }
            // The sequence keeps its frame sound at the source's number, which the build renumbers with the sound
            const attack = decodeSequenceFile(7018, files.get('gwd/cache/sequences/general_graardor_attack.dat')!, 'newer');
            expect(attack.frameSounds!.filter(sound => sound !== 0).map(sound => sound >>> 8)).toEqual([3843]);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('refuses to replace an import from other source bytes without --force', () => {
        const dir = mkdtempSync(join(tmpdir(), 'import-c-'));
        try {
            runImport(options(dir), true);
            const path = join(dir, 'gwd', 'imported.json');
            const provenance = JSON.parse(readFileSync(path, 'utf8'));
            writeFileSync(path, JSON.stringify({ ...provenance, source: { ...provenance.source, data_sha256: 'other' } }));
            expect(() => runImport(options(dir), true)).toThrow(/imported from other source bytes/);
            expect(() => runImport({ ...options(dir), force: true }, true)).not.toThrow();
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    }, 120_000);

    it('checks a mod against a re-import, naming a changed file and one the import does not write', () => {
        const dir = mkdtempSync(join(tmpdir(), 'import-d-'));
        try {
            const { files } = runImport(options(dir), true);
            const modDir = join(dir, 'gwd');
            expect(checkImport(modDir, files)).toEqual([]);
            const sequence = [...files.keys()].find(path => path.startsWith('cache/sequences/'))!;
            writeFileSync(join(modDir, sequence), Buffer.from([0]));
            writeFileSync(join(modDir, 'cache', 'models', 'stray.dat'), Buffer.from([1]));
            expect(checkImport(modDir, files)).toEqual([
                `differs or is missing: ${sequence}`,
                'not from the import: cache/models/stray.dat',
            ]);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    }, 120_000);

    it('writes and checks a mod in a folder of its own, wherever it is (a clone of its repository)', () => {
        const parent = mkdtempSync(join(tmpdir(), 'import-e-'));
        const clone = join(parent, 'runejs-godwars-dungeon-plugin');
        try {
            const { files } = runImport({ ...options(join(parent, 'unused')), modDir: clone }, true);
            expect(existsSync(join(clone, 'imported.json'))).toBe(true);
            expect(existsSync(join(parent, 'unused'))).toBe(false);
            expect(checkImport(clone, files)).toEqual([]);
            // A second import there keeps its keys and its bytes
            const again = runImport({ ...options(join(parent, 'unused')), modDir: clone }, true);
            expect(checkImport(clone, again.files)).toEqual([]);
        } finally {
            rmSync(parent, { recursive: true, force: true });
        }
    }, 120_000);

    it("keeps the previous import's keys when more roots change the order things are reached in", () => {
        const dir = mkdtempSync(join(tmpdir(), 'import-e-'));
        try {
            runImport(options(dir), true);
            const before = JSON.parse(readFileSync(join(dir, 'gwd', 'imported.json'), 'utf8')).imported;
            // Graardor's attack, reached first now, would name his frames after it on a fresh import
            runImport({ ...options(dir), selection: { ...selection, sequences: { general_graardor_attack: 7018 } } }, true);
            const after = JSON.parse(readFileSync(join(dir, 'gwd', 'imported.json'), 'utf8')).imported;
            for (const [kind, keys] of Object.entries(before as Record<string, Record<string, number>>)) {
                expect({ kind, keys: Object.fromEntries(Object.entries(after[kind]).filter(([key]) => key in keys)) }).toEqual({
                    kind,
                    keys,
                });
            }
            expect(after.sequences['gwd:general_graardor_attack']).toBe(7018);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    }, 120_000);
});
