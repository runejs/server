import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findItem, useDynamicItems } from '@engine/config/config-handler';
import type { DynamicItems } from '@engine/config/dynamic-items';
import { Position } from '@engine/world/position';
import type { Lockstep } from './time';
import type { PlayerChannel } from './player';
import { Scene } from './scene';

/**
 * Items a running server adds reach the client while the game runs: the client is sent their definitions (the
 * definition packet) at login and whenever one appears or changes, and draws, names and offers them from those.
 *
 * Which client is which depends on the jars at hand, so each half names its own: RUNEJS_DEFINITIONS_CLIENT_DIR a
 * client with the definitions feature (client branch feat/definition-push and later), RUNEJS_LEGACY_CLIENT_DIR one
 * without, which must never be sent the packet (it would be logged out by it). A half without its client is skipped.
 */
const SEED = 11;
const AT = { x: 3222, y: 3218 };
const FAR = { x: 2757, y: 3477 };

const GRAIL = {
    key: 'dq:harness/lancelot_grail',
    clone: 'rs:steel_med_helm',
    name: "Lancelot's grail",
    examine: 'It looks a great deal like a polished helmet.',
    colours: [[61, 5652]] as [number, number][],
    options: ['Polish', null, null, null, 'Drop'],
    wearable: false,
};

const describeWithFeatures = process.env.RUNEJS_DEFINITIONS_CLIENT_DIR ? describe : describe.skip;

describeWithFeatures('items added while the game runs', () => {
    let ledgerDir: string;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let items: DynamicItems;
    const clientDir = process.env.RUNEJS_CLIENT_DIR;

    beforeAll(async () => {
        process.env.RUNEJS_CLIENT_DIR = process.env.RUNEJS_DEFINITIONS_CLIENT_DIR;
        ledgerDir = mkdtempSync(join(tmpdir(), 'runejs-items-'));
        scene = await Scene.create({ seed: SEED });
        items = useDynamicItems(join(ledgerDir, 'ids.json'));
        // Declared before the player logs in: sent with the login, so the pack is drawn from it straight away.
        const grail = items.declare(GRAIL, true).item!;
        scene.placePlayer({ at: AT, inventory: [grail.gameId] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
        rmSync(ledgerDir, { recursive: true, force: true });
        process.env.RUNEJS_CLIENT_DIR = clientDir;
    });

    it('draws and names an item declared before login, with its own options', async () => {
        const look = await player.look();
        expect(look.inventory.map(item => item.name)).toEqual(["Lancelot's grail"]);
        expect(look.inventory[0].id).toBe(findItem(GRAIL.key)!.gameId);
        const menu = await player.menuFor('item:0');
        expect(menu.options).toContain('Polish');
        expect(menu.options).not.toContain('Wear');
    });

    it('shows an item declared while the player is logged in, once it is given', async () => {
        const bowl = items.declare({ key: 'dq:harness/gawain_grail', clone: 'rs:bowl', name: "Gawain's grail" }, true).item!;
        scene.world.findPlayer(scene.username)!.giveItem(bowl.gameId);
        await time.advance(2);
        expect((await player.look()).inventory.map(item => item.name)).toEqual(["Lancelot's grail", "Gawain's grail"]);
    });

    it('renames an item while the player holds it, without a relog', async () => {
        items.declare({ ...GRAIL, name: 'A polished helmet' }, true);
        await time.advance(2);
        expect((await player.look()).inventory[0].name).toBe('A polished helmet');
    });

    it('keeps them across a region change, which clears the client caches', async () => {
        scene.world.findPlayer(scene.username)!.teleport(new Position(FAR.x, FAR.y, 0));
        await time.advance(6);
        const look = await player.look();
        expect(look.self.position.x).toBe(FAR.x);
        expect(look.inventory.map(item => item.name)).toEqual(['A polished helmet', "Gawain's grail"]);
    });

    it('names one on the floor, and picks it up again', async () => {
        await player.click('item:1', 'Drop');
        await time.advance(3);
        const dropped = (await player.look()).groundItems.find(item => item.name === "Gawain's grail");
        expect(dropped).toBeDefined();
        await player.click(dropped!.ref, 'Take');
        await time.advance(4);
        expect((await player.look()).inventory.map(item => item.name)).toEqual(['A polished helmet', "Gawain's grail"]);
    });
});

const describeWithLegacy = process.env.RUNEJS_LEGACY_CLIENT_DIR ? describe : describe.skip;

describeWithLegacy('a client that cannot take definitions', () => {
    let ledgerDir: string;
    let scene: Scene;
    const clientDir = process.env.RUNEJS_CLIENT_DIR;

    beforeAll(async () => {
        process.env.RUNEJS_CLIENT_DIR = process.env.RUNEJS_LEGACY_CLIENT_DIR;
        ledgerDir = mkdtempSync(join(tmpdir(), 'runejs-items-'));
        scene = await Scene.create({ seed: SEED });
        const grail = useDynamicItems(join(ledgerDir, 'ids.json')).declare(GRAIL, true).item!;
        scene.placePlayer({ at: AT, inventory: [grail.gameId] });
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
        rmSync(ledgerDir, { recursive: true, force: true });
        process.env.RUNEJS_CLIENT_DIR = clientDir;
    });

    it('is sent none, and so stays in the game', async () => {
        const { player, time } = await scene.begin();
        await time.advance(10);
        expect(scene.world.findPlayer(scene.username)?.metadata.clientFeatures ?? 0).toBe(0);
        expect(scene.world.playerOnline(scene.username)).toBe(true);
        expect((await player.look()).self.position.x).toBe(AT.x);
    });
});
