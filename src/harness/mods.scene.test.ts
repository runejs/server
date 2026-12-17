import { cpSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { LandscapeObject } from '@runejs/filestore';
import { activeMods, findItem, findNpc, objectId, shopMap } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Mods as packages (docs/MODS.md#a-mod), with the two mods in src/harness/mods: harness_pack brings an item, a spawn
 * and a hook; harness_addon depends on it, sells its item in a shop of its own and hooks it too. The server loads
 * them in dependency order, the client draws the pack's item from the cache the server built, the spawn lies on the
 * ground, both mods' hooks answer the item's options, and the pack's NPC (docs/MODS.md#config) stands where it spawns
 * with a name and options of its own, as does its own object (M3), placed beside them.
 */
describe('mods', () => {
    const SEED = 51;
    /** Lumbridge, beside the pack's spawn at 3223, 3218. */
    const AT = { x: 3222, y: 3218 };
    // The mods' items get registry ids: a copy of the data, so the checked-in registry is never written.
    const dataDir = mkdtempSync(join(tmpdir(), 'runejs-mods-data-'));
    cpSync('data', dataDir, { recursive: true });

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const charm = () => findItem('harness_pack:lucky_charm')!;

    /** What the chatbox says after `act`, within a few ticks. */
    const said = async (act: () => Promise<unknown>): Promise<string[]> => {
        const before = (await player.look()).chat.length;
        await act();
        let lines: string[] = [];
        for (let tick = 0; tick < 5 && lines.length === 0; tick++) {
            await time.advance(1);
            lines = (await player.look()).chat.slice(before).map(line => line.text);
        }
        return lines;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, dataDir, builtCacheDir: join(dataDir, 'build'), modsDir: 'src/harness/mods' });
        scene.placePlayer({ at: AT, inventory: [charm().gameId, charm().gameId] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
        rmSync(dataDir, { recursive: true, force: true });
    });

    it('load in dependency order', () => {
        expect(activeMods.map(mod => `${mod.namespace} ${mod.manifest.version}`)).toEqual(['harness_pack 1.2.0', 'harness_addon 1.0.0']);
    });

    it("give the pack's item an id, and the client draws it from the built cache", async () => {
        expect(charm().gameId).toBeGreaterThan(0);
        const look = await player.look();
        expect(look.inventory.map(item => [item.id, item.name])).toEqual([
            [charm().gameId, 'Lucky charm'],
            [charm().gameId, 'Lucky charm'],
        ]);
        expect((await player.menuFor('item:0')).options).toContain('Rub');
    });

    it("lay the pack's spawn on the ground", async () => {
        const ground = (await player.look()).groundItems.map(item => [item.name, item.at.x, item.at.y]);
        expect(ground).toContainEqual(['Lucky charm', 3223, 3218]);
    });

    it("answer the item's options with both mods' hooks", async () => {
        expect(await said(() => player.click('item:0', 'Rub'))).toContain('The charm hums.');
        expect(await said(() => player.click('item:1', 'Admire'))).toContain('The charm stall would buy that back.');
    });

    it("open the addon's shop, stocked with the pack's item", () => {
        expect(shopMap['harness_addon:charm_stall']?.name).toBe('Charm stall');
        expect(shopMap['harness_addon:charm_stall']?.originalStock).toEqual([
            { itemKey: 'harness_pack:lucky_charm', amount: 5, restock: 60 },
        ]);
    });

    it("spawn the pack's NPC, which the client draws with its own name and options", async () => {
        const knight = (await player.look()).entities.find(entity => entity.type === 'npc' && entity.name === 'The False Knight');
        expect(knight).toBeDefined();
        expect(knight!.at).toMatchObject({ x: 3224, y: 3220 });
        expect((await player.menuFor(knight!.ref)).options).toEqual(expect.arrayContaining(['Talk-to', 'Attack', 'Challenge']));
        expect(findNpc('harness_pack:false_knight').gameId).toBeGreaterThanOrEqual(5046);
    });

    it("place the pack's own object (a quest prop), which the client draws with its own name and options", async () => {
        const stoneId = objectId('harness_pack:runed_stone')!;
        expect(stoneId).toBeGreaterThanOrEqual(19122);
        scene.world.globalInstance.spawnGameObject({
            objectId: stoneId,
            x: 3220,
            y: 3220,
            level: 0,
            type: 10,
            orientation: 0,
        } as LandscapeObject);
        await time.advance(2);
        const stone = (await player.look()).entities.find(entity => entity.type === 'object' && entity.name === 'Runed stone');
        expect(stone).toBeDefined();
        expect((await player.menuFor(stone!.ref)).options).toEqual(expect.arrayContaining(['Read', 'Touch']));
    });
});
