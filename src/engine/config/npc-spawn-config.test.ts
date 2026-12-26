import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Filestore } from '@runejs/filestore';
import * as registry from '../../../data/config/npc-registry.json';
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

    // One whom the client shows by a variable is in the cache as another NPC, without a name: easily missed, and put there a second time
    it('never put somebody beside an NPC that already shows them', async () => {
        const NEAR = 15;
        const cache = new Map(new Filestore('cache', { xteas: {} }).configStore.npcStore.decodeNpcStore().map(npc => [npc.gameId, npc]));
        const ids = registry.ids as Record<string, number>;
        const placed = (await loadNpcSpawnConfigurations(join('data', 'config', 'npc-spawns'))).map(({ npcKey, spawnPosition: at }) => ({
            npcKey,
            at,
            id: ids[npcKey],
        }));
        const shifting = placed.flatMap(each => {
            const forms = cache.get(each.id)?.childrenIds?.filter(form => form > 0) ?? [];
            return forms.length ? [{ ...each, forms }] : [];
        });
        expect(shifting.length).toBeGreaterThan(100);
        const twice = placed.flatMap(({ npcKey, at, id }) =>
            shifting
                .filter(({ forms }) => forms.includes(id))
                .filter(({ at: { x, y, level } }) => level === at.level && Math.max(Math.abs(x - at.x), Math.abs(y - at.y)) <= NEAR)
                .map(other => `${npcKey} at ${at.x},${at.y}: ${other.npcKey} at ${other.at.x},${other.at.y}`),
        );
        expect(twice).toEqual([]);
    });
});
