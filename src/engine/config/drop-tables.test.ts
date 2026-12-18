import { readFileSync } from 'fs';
import { readdirSync } from 'fs';
import { join } from 'path';
import { type SharedDropTable, dropTableProblems } from './drop-tables';

describe('drop table problems', () => {
    const tables: Record<string, SharedDropTable> = { 'rs:herb_drop_table': { source: 'test', drops: [] } };

    it('names a drop with neither an item nor a table, an unknown table, and an unreadable frequency', () => {
        expect(
            dropTableProblems(
                [
                    { itemKey: 'rs:bones', frequency: 'always' },
                    { table: 'rs:herb_drop_table', frequency: '15/128', group: 'main' },
                    { frequency: '1/2' },
                    { table: 'rs:gem_table', frequency: '1/2' },
                    { itemKey: 'rs:coins', frequency: 'often' },
                ],
                tables,
            ),
        ).toEqual([
            'drop 2 names neither an item nor a table',
            'drop 3 names an unknown table rs:gem_table',
            'drop 4 has an unreadable frequency "often"',
        ]);
    });

    it('finds nothing wrong in the shared tables themselves', () => {
        const shared = JSON.parse(readFileSync(join(__dirname, '../../../data/config/drop-tables.json'), 'utf8')).tables as Record<
            string,
            SharedDropTable
        >;
        expect(
            Object.entries(shared).flatMap(([key, table]) => dropTableProblems(table.drops, shared).map(problem => `${key}: ${problem}`)),
        ).toEqual([]);
    });
});

describe("the NPCs' drop tables", () => {
    const configDir = join(__dirname, '../../../data/config');
    const shared = JSON.parse(readFileSync(join(configDir, 'drop-tables.json'), 'utf8')).tables as Record<string, SharedDropTable>;
    const items = new Set(Object.keys(JSON.parse(readFileSync(join(configDir, 'item-registry.json'), 'utf8')).ids));

    it('name only items we have and shared tables there are, at readable chances', () => {
        const problems: string[] = [];
        const check = (where: string, drops: { itemKey?: string }[] | undefined) => {
            if (!drops) return;
            problems.push(...dropTableProblems(drops as never, shared).map(problem => `${where}: ${problem}`));
            for (const drop of drops) {
                if (drop.itemKey && !drop.itemKey.includes(':noted') && !items.has(drop.itemKey) && drop.itemKey.startsWith('rs:')) {
                    problems.push(`${where}: no item ${drop.itemKey}`);
                }
            }
        };
        for (const table of Object.values(shared)) check('shared', table.drops);
        const files = readdirSync(join(configDir, 'npcs'), { recursive: true })
            .map(String)
            .filter(file => file.endsWith('.json'));
        for (const file of files) {
            const entries = JSON.parse(readFileSync(join(configDir, 'npcs', file), 'utf8')) as Record<string, Record<string, unknown>>;
            for (const [key, entry] of Object.entries(entries)) {
                const all = key === 'presets' ? Object.entries(entry) : [[key, entry] as const];
                for (const [name, config] of all as [string, Record<string, unknown>][]) {
                    check(name, config.drop_table as never);
                    for (const variation of (config.variations as Record<string, unknown>[] | undefined) ?? []) {
                        check(`${name}:${variation.suffix}`, variation.drop_table as never);
                    }
                }
            }
        }
        expect(problems).toEqual([]);
    });
});
