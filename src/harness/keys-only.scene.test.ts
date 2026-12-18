import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findItem, itemRegistry, useDynamicItems } from '@engine/config/config-handler';
import { findRawItem } from '@engine/config/item-additions';
import { NATIVE_ITEM_COUNT } from '@engine/config/item-registry';
import { handleAdminRequest } from '@server/admin/admin-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

// The canon, where a running server keeps the numbers it gives: a copy, so the checked-in one is never written
const canon = mkdtempSync(join(tmpdir(), 'runejs-keys-canon-'));
cpSync('data/quests/dynamic', canon, { recursive: true });
process.env.RUNEJS_DYNAMIC_QUESTS = canon;

afterAll(() => rmSync(canon, { recursive: true, force: true }));

/** A copy of the data, whose registries a boot may write. */
const dataCopy = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'runejs-keys-data-'));
    cpSync('data', join(dir, 'data'), { recursive: true });
    return dir;
};

/** The highest item group version a registry file records. */
const latest = (registry: { builds: { items: Record<string, number> } }): number => Math.max(...Object.values(registry.builds.items));

const names = async (player: PlayerChannel): Promise<(string | null)[]> => (await player.look()).inventory.map(item => item.name);

/**
 * One allocator per kind (docs/MODS.md#numbering): an item a mod brings, one added live and a quest's, in one session,
 * each the lowest number free at its time, past the game's own, from the one item registry.
 */
describe('items from every source', () => {
    let work: string;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        work = dataCopy();
        scene = await Scene.create({
            seed: 71,
            dataDir: join(work, 'data'),
            builtCacheDir: join(work, 'build'),
            modsDir: 'src/harness/mods',
        });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
        rmSync(work, { recursive: true, force: true });
    });

    it('take their numbers from one registry, each the lowest free, and the client shows all three', async () => {
        const mod = findItem('harness_pack:lucky_charm')!.gameId;
        expect(mod).toBeGreaterThanOrEqual(NATIVE_ITEM_COUNT);

        const liveNumber = itemRegistry.nextFreeId;
        const added = (await handleAdminRequest({
            op: 'item_add',
            namespace: 'harness',
            slug: 'live_cup',
            clone: 'rs:bowl',
            edit: { cache: { name: 'Live cup' } },
        })) as { errors: string[]; id: number };
        expect(added.errors).toEqual([]);
        expect(added.id).toBe(liveNumber);

        // The registry now holds the live number too: the quest's item takes the next lowest
        const questNumber = itemRegistry.nextFreeId;
        expect(questNumber).not.toBe(liveNumber);
        const quest = useDynamicItems(join(canon, 'ids.json')).declare(
            { key: 'dq:harness/quest_cup', clone: 'rs:bowl', name: 'Quest cup', examine: 'Declared in canon.' },
            true,
        ).item!;
        expect(quest.gameId).toBe(questNumber);
        expect(new Set([mod, liveNumber, questNumber]).size).toBe(3);

        const me = scene.world.findPlayer(scene.username)!;
        for (const id of [mod, liveNumber, questNumber]) {
            me.inventory.add({ itemId: id, amount: 1 });
        }
        await time.advance(2);
        expect(await names(player)).toEqual(expect.arrayContaining(['Lucky charm', 'Live cup', 'Quest cup']));
    });
});

/**
 * A static item committed with a number the deployed server had already given an item added live (the commit made
 * without a canon pull): the read-only server keeps the live item's number, moves the committed one, records the
 * move beside the canon, boots and serves both; a writable build after a pull folds the move into the committed
 * registry, once.
 */
describe('a committed item whose number a live item holds', () => {
    let work: string;
    let registryPath: string;
    let liveNumber: number;

    beforeAll(() => {
        work = dataCopy();
        registryPath = join(work, 'data', 'config', 'item-registry.json');
        // The live item the first describe added on this canon holds its number
        liveNumber = JSON.parse(readFileSync(join(canon, 'item-additions.json'), 'utf8')).ids['harness:live_cup'];
        expect(liveNumber).toBeGreaterThanOrEqual(NATIVE_ITEM_COUNT);
        // A developer's commit: a new static item, numbered where the live one already is
        const bowl = findRawItem(join(work, 'data', 'config', 'items'), 'rs:bowl')!;
        const config = { ...bowl.config, cache: { ...bowl.config.cache, name: 'Dev bowl', noted: undefined } };
        writeFileSync(join(work, 'data', 'config', 'items', 'dev-bowl.json'), JSON.stringify({ 'rs:dev_bowl': config }));
        const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
        registry.ids['rs:dev_bowl'] = liveNumber;
        writeFileSync(registryPath, JSON.stringify(registry, null, 4));
    });

    afterAll(() => {
        delete process.env.RUNEJS_REGISTRY_READONLY;
        rmSync(work, { recursive: true, force: true });
    });

    it('boots read-only, keeps the live number, moves the committed item, and serves both', async () => {
        const committed = readFileSync(registryPath, 'utf8');
        process.env.RUNEJS_REGISTRY_READONLY = '1';
        const scene = await Scene.create({ seed: 72, dataDir: join(work, 'data'), builtCacheDir: join(work, 'build') });
        try {
            const live = findItem('harness:live_cup')!.gameId;
            const moved = findItem('rs:dev_bowl')!.gameId;
            expect(live).toBe(liveNumber);
            expect(moved).not.toBe(liveNumber);
            // Recorded beside the canon, with the item group the move made; the committed registry is untouched
            const layer = JSON.parse(readFileSync(join(canon, 'registry', 'items.json'), 'utf8'));
            expect(layer.moves).toEqual({ 'rs:dev_bowl': moved });
            expect(layer.builds.items.version).toBeGreaterThan(latest(JSON.parse(committed)));
            expect(readFileSync(registryPath, 'utf8')).toBe(committed);

            scene.placePlayer({ at: { x: 3222, y: 3218 }, inventory: [live, moved] });
            const { player, time } = await scene.begin();
            await time.advance(2);
            expect(await names(player)).toEqual(['Live cup', 'Dev bowl']);
        } finally {
            await scene.destroy();
            delete process.env.RUNEJS_REGISTRY_READONLY;
        }
    }, 300_000);

    it('is folded in by the next writable build after a pull, once, versioned past the live build', async () => {
        const layer = JSON.parse(readFileSync(join(canon, 'registry', 'items.json'), 'utf8'));
        const first = await Scene.create({ seed: 73, dataDir: join(work, 'data'), builtCacheDir: join(work, 'build-fold') });
        await first.destroy();
        const folded = JSON.parse(readFileSync(registryPath, 'utf8'));
        expect(folded.ids['rs:dev_bowl']).toBe(layer.moves['rs:dev_bowl']);
        expect(folded.ids['harness:live_cup']).toBeUndefined();
        expect(latest(folded)).toBeGreaterThanOrEqual(layer.builds.items.version);

        const once = readFileSync(registryPath, 'utf8');
        const second = await Scene.create({ seed: 74, dataDir: join(work, 'data'), builtCacheDir: join(work, 'build-again') });
        await second.destroy();
        expect(readFileSync(registryPath, 'utf8')).toBe(once);
        expect(existsSync(join(canon, 'registry', 'items.json'))).toBe(true);
    }, 300_000);
});
