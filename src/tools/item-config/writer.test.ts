import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ConfigFolder } from './sources';
import { writeItem } from './writer';

describe('writeItem', () => {
    let root: string;
    let folder: ConfigFolder;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), 'item-config-'));
        folder = new ConfigFolder(root);
        writeFileSync(
            join(root, 'daggers.json'),
            '{\n    "rs:bronze_dagger": {\n        "game_id": 1205,\n        "equipment_data": { "equipment_slot": "main_hand" }\n    }\n}\n',
        );
    });

    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('splices a new item in without touching the rest of the file', () => {
        const result = writeItem(folder, folder.scan(), {
            file: 'daggers.json',
            key: 'rs:iron_dagger',
            config: { game_id: 1203, tradable: true },
        });
        expect(result).toEqual({ file: 'daggers.json', key: 'rs:iron_dagger', created: false, replaced: false, reformatted: false });
        expect(readFileSync(join(root, 'daggers.json'), 'utf8')).toBe(
            '{\n    "rs:bronze_dagger": {\n        "game_id": 1205,\n        "equipment_data": { "equipment_slot": "main_hand" }\n    },\n' +
                '    "rs:iron_dagger": {\n        "game_id": 1203,\n        "tradable": true\n    }\n}\n',
        );
    });

    it('creates a file, including a folder, when there is none', () => {
        const result = writeItem(folder, folder.scan(), { file: 'equipment/new.json', key: 'rs:thing', config: { game_id: 7 } });
        expect(result.created).toBe(true);
        expect(folder.read('equipment/new.json')).toEqual({ 'rs:thing': { game_id: 7 } });
    });

    it('refuses a key or game id already in use unless told otherwise', () => {
        expect(() =>
            writeItem(folder, folder.scan(), { file: 'daggers.json', key: 'rs:bronze_dagger', config: { game_id: 1205 } }),
        ).toThrow(/already defined in daggers.json/);
        expect(() => writeItem(folder, folder.scan(), { file: 'daggers.json', key: 'rs:other', config: { game_id: 1205 } })).toThrow(
            /Game id 1205 already belongs to rs:bronze_dagger/,
        );
        expect(() =>
            writeItem(folder, folder.scan(), { file: 'other.json', key: 'rs:bronze_dagger', config: { game_id: 1 }, replace: true }),
        ).toThrow(/defined in daggers.json, not other.json/);
        const result = writeItem(folder, folder.scan(), {
            file: 'daggers.json',
            key: 'rs:other',
            config: { game_id: 1205 },
            allowDuplicateId: true,
        });
        expect(result.created).toBe(false);
    });

    it('replaces in place and re-serialises the file', () => {
        const result = writeItem(folder, folder.scan(), {
            file: 'daggers.json',
            key: 'rs:bronze_dagger',
            config: { game_id: 1205, weight: 1 },
            replace: true,
        });
        expect(result.replaced).toBe(true);
        expect(result.reformatted).toBe(true);
        expect(folder.read('daggers.json')).toEqual({ 'rs:bronze_dagger': { game_id: 1205, weight: 1 } });
    });

    it('puts presets first', () => {
        writeItem(folder, folder.scan(), { file: 'daggers.json', key: 'rs:dagger_base', config: { tradable: true }, preset: true });
        expect(Object.keys(folder.read('daggers.json'))).toEqual(['presets', 'rs:bronze_dagger']);
        expect(folder.scan().presets).toEqual([{ key: 'rs:dagger_base', file: 'daggers.json', config: { tradable: true }, preset: true }]);
    });

    it('ignores ___ comment keys when scanning', () => {
        writeFileSync(join(root, 'notes.json'), '{\n    "___about": "bows that need watching",\n    "rs:thing": { "game_id": 7 }\n}\n');
        const scan = folder.scan();
        expect(scan.items.map(item => item.key)).toEqual(['rs:bronze_dagger', 'rs:thing']);
        expect(scan.problems).toEqual([]);
    });

    it('rejects paths outside the folder and non-JSON names', () => {
        expect(() => writeItem(folder, folder.scan(), { file: '../x.json', key: 'rs:x', config: {} })).toThrow(/relative to/);
        expect(() => writeItem(folder, folder.scan(), { file: 'x.md', key: 'rs:x', config: {} })).toThrow(/relative to/);
        expect(() => writeItem(folder, folder.scan(), { file: 'x.json', key: 'Bad Key', config: {} })).toThrow(/snake case/);
    });
});
