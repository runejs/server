import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { loadNpcSpawnConfigurations } from './npc-spawn-config';

describe('NPC spawn files', () => {
    it('are read from every folder, each spawn knowing its file', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'runejs-npc-spawns-'));
        try {
            mkdirSync(join(dir, 'varrock'));
            writeFileSync(
                join(dir, 'varrock', 'inn.json'),
                JSON.stringify([{ npc: 'rs:man', spawn_x: 1, spawn_y: 2, movement_radius: 3 }]),
            );
            writeFileSync(join(dir, 'lumbridge.json'), JSON.stringify([{ npc: 'rs:hans', spawn_x: 4, spawn_y: 5, spawn_level: 1 }]));
            writeFileSync(join(dir, 'notes.txt'), 'not a spawn file');
            const spawns = (await loadNpcSpawnConfigurations(dir)).sort((a, b) => a.npcKey.localeCompare(b.npcKey));
            expect(
                spawns.map(spawn => [spawn.npcKey, spawn.source, spawn.spawnPosition.x, spawn.spawnPosition.level, spawn.movementRadius]),
            ).toEqual([
                ['rs:hans', 'lumbridge.json', 4, 1, 0],
                ['rs:man', 'varrock/inn.json', 1, 0, 3],
            ]);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    // The loader takes every file's spawns: an NPC two of them have, or one has twice, would stand there twice
    it('never put one NPC on one tile twice between them', async () => {
        const filesByPlace = new Map<string, string[]>();
        for (const { npcKey, spawnPosition, source } of await loadNpcSpawnConfigurations(join('data', 'config', 'npc-spawns'))) {
            const place = `${npcKey} at ${spawnPosition.x},${spawnPosition.y},${spawnPosition.level}`;
            filesByPlace.set(place, [...(filesByPlace.get(place) ?? []), source!]);
        }
        expect(filesByPlace.size).toBeGreaterThan(5_000);
        expect([...filesByPlace].filter(([, files]) => files.length > 1).map(([place, files]) => `${place}: ${files.join(', ')}`)).toEqual(
            [],
        );
    });
});
