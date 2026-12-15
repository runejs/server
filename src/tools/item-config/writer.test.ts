import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ConfigFolder } from './sources';
import { writeItem } from './writer';

const cache = { name: 'Dagger' };

describe('writeItem', () => {
    let root: string;
    let folder: ConfigFolder;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), 'item-config-'));
        folder = new ConfigFolder(root);
        writeFileSync(
            join(root, 'daggers.json'),
            '{\n    "rs:bronze_dagger": {\n        "cache": { "name": "Bronze dagger" },\n        "equipment_data": { "equipment_slot": "main_hand" }\n    }\n}\n',
        );
    });

    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('splices a new item in without touching the rest of the file', () => {
        const result = writeItem(folder, folder.scan(), {
            file: 'daggers.json',
            key: 'rs:iron_dagger',
            config: { cache, tradable: true },
        });
        expect(result).toEqual({ file: 'daggers.json', key: 'rs:iron_dagger', created: false, replaced: false, reformatted: false });
        expect(readFileSync(join(root, 'daggers.json'), 'utf8')).toBe(
            '{\n    "rs:bronze_dagger": {\n        "cache": { "name": "Bronze dagger" },\n        "equipment_data": { "equipment_slot": "main_hand" }\n    },\n' +
                '    "rs:iron_dagger": {\n        "cache": {\n            "name": "Dagger"\n        },\n        "tradable": true\n    }\n}\n',
        );
    });

    it('creates a file, including a folder, when there is none', () => {
        const result = writeItem(folder, folder.scan(), { file: 'equipment/new.json', key: 'rs:thing', config: { cache } });
        expect(result.created).toBe(true);
        expect(folder.read('equipment/new.json')).toEqual({ 'rs:thing': { cache } });
    });

    it('refuses a key already in use unless told to replace it, and a file other than its own', () => {
        expect(() => writeItem(folder, folder.scan(), { file: 'daggers.json', key: 'rs:bronze_dagger', config: { cache } })).toThrow(
            /already defined in daggers.json/,
        );
        expect(() =>
            writeItem(folder, folder.scan(), { file: 'other.json', key: 'rs:bronze_dagger', config: { cache }, replace: true }),
        ).toThrow(/defined in daggers.json, not other.json/);
    });

    it('requires a cache block on an item and refuses one on a preset', () => {
        expect(() => writeItem(folder, folder.scan(), { file: 'daggers.json', key: 'rs:blank', config: { tradable: true } })).toThrow(
            /no cache block/,
        );
        expect(() => writeItem(folder, folder.scan(), { file: 'daggers.json', key: 'rs:base', config: { cache }, preset: true })).toThrow(
            /preset cannot carry a cache block/,
        );
        const withVariations = writeItem(folder, folder.scan(), {
            file: 'daggers.json',
            key: 'rs:pie',
            config: { variations: [{ suffix: 'whole', cache }] },
        });
        expect(withVariations.created).toBe(false);
    });

    it('replaces in place and re-serialises the file', () => {
        const result = writeItem(folder, folder.scan(), {
            file: 'daggers.json',
            key: 'rs:bronze_dagger',
            config: { cache, weight: 1 },
            replace: true,
        });
        expect(result.replaced).toBe(true);
        expect(result.reformatted).toBe(true);
        expect(folder.read('daggers.json')).toEqual({ 'rs:bronze_dagger': { cache, weight: 1 } });
    });

    it('puts presets first', () => {
        writeItem(folder, folder.scan(), { file: 'daggers.json', key: 'rs:dagger_base', config: { tradable: true }, preset: true });
        expect(Object.keys(folder.read('daggers.json'))).toEqual(['presets', 'rs:bronze_dagger']);
        expect(folder.scan().presets).toEqual([{ key: 'rs:dagger_base', file: 'daggers.json', config: { tradable: true }, preset: true }]);
    });

    it('ignores ___ comment keys when scanning', () => {
        writeFileSync(join(root, 'notes.json'), '{\n    "___about": "bows that need watching",\n    "rs:thing": { "cache": {} }\n}\n');
        const scan = folder.scan();
        expect(scan.items.map(item => item.key)).toEqual(['rs:bronze_dagger', 'rs:thing']);
        expect(scan.problems).toEqual([]);
    });

    it('rejects paths outside the folder and non-JSON names', () => {
        expect(() => writeItem(folder, folder.scan(), { file: '../x.json', key: 'rs:x', config: { cache } })).toThrow(/relative to/);
        expect(() => writeItem(folder, folder.scan(), { file: 'x.md', key: 'rs:x', config: { cache } })).toThrow(/relative to/);
        expect(() => writeItem(folder, folder.scan(), { file: 'x.json', key: 'Bad Key', config: { cache } })).toThrow(/snake case/);
    });
});
