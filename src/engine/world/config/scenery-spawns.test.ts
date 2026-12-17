import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { namedKeyProblem } from '@engine/mods/content';
import { modScenerySpawns } from './scenery-spawns';

describe("a mod's scenery spawns", () => {
    it('place objects named by key, a 435 one as rs:object/<n>, and refuse one the mod cannot see or that is none', () => {
        const dir = mkdtempSync(join(tmpdir(), 'mod-scenery-'));
        try {
            writeFileSync(
                join(dir, 'trollheim.json'),
                JSON.stringify([
                    { object: 'gwd:hole', x: 2917, y: 3745, type: 10, orientation: 1 },
                    { object: 'rs:object/1276', x: 2920, y: 3745 },
                    { object: 'other:thing', x: 1, y: 1 },
                    { object: 'gwd:nothing', x: 1, y: 1 },
                ]),
            );
            const source = { namespace: 'gwd', dir, visible: new Set(['rs', 'gwd']) };
            const ids: Record<string, number> = { 'gwd:hole': 26417 };
            const objectId = (key: string) => (key.startsWith('rs:object/') ? Number(key.slice(10)) : ids[key]);
            const problems: string[] = [];
            const spawns = modScenerySpawns([source], objectId, namedKeyProblem, problems);
            expect(spawns).toEqual([
                { objectId: 26417, x: 2917, y: 3745, level: 0, type: 10, orientation: 1 },
                { objectId: 1276, x: 2920, y: 3745, level: 0, type: 10, orientation: 0 },
            ]);
            expect(problems).toEqual([
                "gwd names other:thing in gwd's scenery spawns (trollheim.json), but does not depend on other (add it to depends_on)",
                "gwd's scenery spawns (trollheim.json) spawn gwd:nothing, which is no object",
            ]);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
