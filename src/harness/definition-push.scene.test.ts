import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findItem, useDynamicItems } from '@engine/config/config-handler';
import type { DynamicItems } from '@engine/config/dynamic-items';
import { dialogue } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { describeNeeding } from './scene-needs';
import type { Lockstep } from './time';

/**
 * Items a running server adds reach the client while the game runs: the client is sent their definitions (the
 * definition packet) at login and whenever one appears or changes, and draws, names and offers them from those.
 *
 * RUNEJS_DEFINITIONS_CLIENT_DIR names a client with the definitions feature (client branch feat/definition-push and later),
 * and is the harness's own unless set. A client without it never comes this far: a server turns it away at login by its
 * `minimumClientRelease` (client-release.scene.test.ts).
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

const describeWithFeatures = describeNeeding('RUNEJS_DEFINITIONS_CLIENT_DIR');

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

    it('is never turned away: it can show them', () => {
        expect(scene.world.playerOnline(scene.username)).toBe(true);
    });
});
