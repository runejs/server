import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { dynamicItems, findItem, useDynamicItems, widgets } from '@engine/config/config-handler';
import type { DynamicItems } from '@engine/config/dynamic-items';
import { dialogue } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import type { Lockstep } from './time';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { Conversation } from './util/conversation';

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

    it('is never turned away: it can show them', () => {
        expect(scene.world.playerOnline(scene.username)).toBe(true);
    });
});

const describeWithLegacy = process.env.RUNEJS_LEGACY_CLIENT_DIR ? describe : describe.skip;

describeWithLegacy('a client without the definitions packet', () => {
    /** An item id past every static item, with no definition the client could have. */
    const UNKNOWN = 30500;
    const clientDir = process.env.RUNEJS_CLIENT_DIR;
    let ledgerDir: string;

    beforeAll(() => {
        process.env.RUNEJS_CLIENT_DIR = process.env.RUNEJS_LEGACY_CLIENT_DIR;
    });
    beforeEach(() => {
        ledgerDir = mkdtempSync(join(tmpdir(), 'runejs-items-'));
    });
    afterEach(() => rmSync(ledgerDir, { recursive: true, force: true }));
    afterAll(() => {
        process.env.RUNEJS_CLIENT_DIR = clientDir;
    });

    describe('shown an item id it has no definition for', () => {
        let scene: Scene;
        let player: PlayerChannel;
        let time: Lockstep;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            useDynamicItems(join(mkdtempSync(join(tmpdir(), 'runejs-items-')), 'ids.json'));
            scene.placePlayer({ at: AT });
            ({ player, time } = await scene.begin());
            await time.advance(2);
        }, 180_000);

        afterAll(async () => {
            await scene.destroy();
        });

        const self = () => scene.world.findPlayer(scene.username)!;

        it('draws it in the pack as a nameless item and offers its default menu, without failing', async () => {
            self().inventory.set(0, { itemId: UNKNOWN, amount: 1 });
            self().outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, self().inventory);
            await time.advance(2);
            const look = await player.look();
            expect(look.inventory.map(item => [item.id, item.name])).toEqual([[UNKNOWN, 'null']]);
            expect((await player.menuFor('item:0')).options.length).toBeGreaterThan(0);
        });

        it('draws it on the ground the same way', async () => {
            scene.world.globalInstance.spawnWorldItem({ itemId: UNKNOWN, amount: 1 }, new Position(AT.x + 1, AT.y, 0));
            await time.advance(2);
            expect((await player.look()).groundItems.map(item => [item.id, item.name])).toContainEqual([UNKNOWN, 'null']);
        });

        it('shows it beside a dialogue line', async () => {
            void dialogue([self()], [item => [UNKNOWN, 'You look at it.']]);
            expect(await new Conversation(player, time).until('You look at it.')).toContain('You look at it.');
        });

        it('stays in the game through all of it: nothing crashed or fell out of step', async () => {
            await time.advance(5);
            expect(scene.world.playerOnline(scene.username)).toBe(true);
            expect((await player.look()).self.position.x).toBe(AT.x);
        });

        it('is turned away, with a notice, when the world gets its first quest item', async () => {
            const told = jest.spyOn(self(), 'sendMessage');
            dynamicItems!.declare(GRAIL, true);
            await time.advance(12);
            expect(String(told.mock.calls[0]?.[0])).toContain('items your client cannot show');
            expect(scene.world.playerOnline(scene.username)).toBe(false);
        });
    });

    describe('logging in to a world that has quest items', () => {
        let scene: Scene;
        let shown: string[] = [];

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            const grail = useDynamicItems(join(mkdtempSync(join(tmpdir(), 'runejs-items-')), 'ids.json')).declare(GRAIL, true).item!;
            scene.placePlayer({ at: AT, inventory: [grail.gameId] });
            const { player, time } = await scene.begin();
            // The notice is in the client's chatbox until the logout clears it.
            for (let tick = 0; tick < 10 && !shown.some(line => line.includes('cannot show')); tick++) {
                shown = (await player.look()).chat.map(line => line.text);
                await time.advance(1);
            }
            await time.advance(12);
        }, 180_000);

        afterAll(async () => {
            await scene.destroy();
        });

        it('is sent no definitions, told in its chatbox to update, and logged out', () => {
            expect(shown).toContainEqual(expect.stringContaining('items your client cannot show'));
            expect(scene.world.playerOnline(scene.username)).toBe(false);
        });
    });
});
