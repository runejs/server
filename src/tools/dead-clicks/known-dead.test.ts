import { existsSync, readFileSync } from 'fs';
import { itemSpawns, npcSpawns } from '@engine/config/config-handler';
import { activateGameWorld } from '@engine/world';
import { ManualTickDriver } from '@engine/world/tick-driver';
import { logger } from '@runejs/common';
import { filestore, loadServerConfiguration } from '@server/game/game-server';
import { keepOutOfTheCatalogue } from './answers';
import { itemOptions, npcOptions, objectOptions } from './dead';
import { type Dead, KNOWN_DEAD, type KnownDead, notKnown } from './known';

/**
 * No new dead clicks: every option on the map's objects, the spawned NPCs and the items is answered by some hook, or is one
 * known-dead.json already has. It loads the server's whole config and plugins, so it takes a while.
 *
 * When it fails, answer the click. For an NPC or item that is new and whose content comes later, say so in the merge and
 * run `npm run clicks:dead` with --rewrite-known.
 */
describe('the dead clicks', () => {
    const SQUARES = { x: 128, y: 256 };
    let known: KnownDead;
    let placed = 0;
    let spawns: string[] = [];
    let unloaded: string[] = [];
    const dead: Record<Dead['kind'], Dead[]> = { objects: [], npcs: [], items: [] };

    beforeAll(async () => {
        const level = logger.pinoLogger.level;
        logger.pinoLogger.level = 'silent';
        keepOutOfTheCatalogue();
        if (!existsSync('dist/plugins')) {
            throw new Error('The plugin loader finds the plugins by their build: run npm run build first.');
        }
        const errors = jest.spyOn(logger, 'error');
        await loadServerConfiguration();
        spawns = [...new Set(npcSpawns.map(spawn => spawn.npcKey))];
        // Some plugins read the world as they load, so there is one: empty, and it never ticks
        npcSpawns.length = 0;
        itemSpawns.length = 0;
        await activateGameWorld(new ManualTickDriver());
        unloaded = errors.mock.calls.map(call => String(call[0])).filter(message => message.startsWith('Error loading plugin'));
        errors.mockRestore();
        known = JSON.parse(readFileSync(KNOWN_DEAD, 'utf8'));

        const optionsOf = objectOptions();
        for (let x = 0; x < SQUARES.x; x++) {
            for (let y = 0; y < SQUARES.y; y++) {
                const map = filestore.regionStore.getMapFile(x, y);
                for (const object of (map && filestore.regionStore.getLandscapeFile(x, y)?.landscapeObjects) || []) {
                    placed++;
                    const bridged = (map!.tileSettings[1][object.x & 63][object.y & 63] & 0x2) === 2;
                    for (const { option, name, answer } of optionsOf(object, {
                        x: object.x,
                        y: object.y,
                        level: object.level - (bridged ? 1 : 0),
                    })) {
                        if (answer === 'never') {
                            dead.objects.push({ kind: 'objects', id: object.objectId, name, option });
                        }
                    }
                }
            }
        }
        for (const id of spawns) {
            dead.npcs.push(
                ...npcOptions(id)
                    .filter(({ answer }) => answer === 'never')
                    .map(({ name, option }) => ({ kind: 'npcs' as const, id, name, option })),
            );
        }
        dead.items.push(
            ...itemOptions()
                .filter(({ answer }) => answer === 'never')
                .map(({ key: id, name, option }) => ({ kind: 'items' as const, id, name, option })),
        );
        logger.pinoLogger.level = level;
    }, 300_000);

    it('are checked over the whole map and all the plugins', () => {
        // Fewer would mean the map or the plugins did not load, and the checks below looked at nothing or at too much
        expect(placed).toBeGreaterThan(1_500_000);
        expect(spawns.length).toBeGreaterThan(500);
        expect(unloaded).toEqual([]);
    });

    it.each(['objects', 'npcs', 'items'] as const)('are all known already: %s', kind => {
        expect(notKnown(dead[kind], known)).toEqual([]);
    });
});
