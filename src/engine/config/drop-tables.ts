import { readFileSync } from 'fs';
import { dataPath } from '@engine/config/data-dir';
import type { DropTable } from '@engine/config/npc-config';

/**
 * A table many NPCs share, rolled from a drop that names it (`{ "table": "rs:herb_drop_table", ... }`): the herb
 * table, the gem table, the rare drop table. Its drops roll as an NPC's own do.
 */
export interface SharedDropTable {
    /** Where the table comes from, in words, with any guess named. */
    source: string;
    drops: DropTable[];
    /** Rolled out of fewer parts for a killer who wears this, so that less of the roll comes to nothing (the gem table and the ring of wealth). */
    denserFor?: { worn: string; outOf: number };
}

let loaded: Record<string, SharedDropTable> | null = null;

/**
 * The shared drop tables, read from data/config/drop-tables.json once.
 */
export const sharedDropTables = (): Record<string, SharedDropTable> => {
    loaded ??= (
        JSON.parse(readFileSync(dataPath('config', 'drop-tables.json'), 'utf8')) as {
            tables: Record<string, SharedDropTable>;
        }
    ).tables;
    return loaded;
};

/**
 * What is wrong with a drop table: a drop that names none of an item, a table and a maker (or more than one), a table not among the
 * shared ones, or a frequency that is not `always` or a fraction.
 */
export const dropTableProblems = (drops: DropTable[], tables: Record<string, SharedDropTable>): string[] =>
    drops.flatMap((drop, index) => {
        const problems: string[] = [];
        const named = [drop.itemKey, drop.table, drop.maker].filter(name => name !== undefined).length;
        if (named !== 1) {
            problems.push(`drop ${index} names ${named === 0 ? 'neither an item nor a table' : 'both an item and a table'}`);
        }
        if (drop.table !== undefined && !tables[drop.table]) {
            problems.push(`drop ${index} names an unknown table ${drop.table}`);
        }
        if (drop.frequency !== 'always' && !/^\d+(\.\d+)?\/\d+(\.\d+)?$/.test(drop.frequency)) {
            problems.push(`drop ${index} has an unreadable frequency "${drop.frequency}"`);
        }
        return problems;
    });
