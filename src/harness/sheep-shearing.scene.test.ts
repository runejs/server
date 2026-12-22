import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** The brown sheep (1765), one of the three kinds in Fred's field: shorn once, bald to the client, and not shorn again. */
describe('shearing a brown sheep', () => {
    const BROWN = 1765;
    const BROWN_SHORN = 1764;
    const INVENTORY_TAB = 3;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let sheep: Npc;
    const said: string[] = [];

    const server = () => scene.world.findPlayer(scene.username)!;
    const wool = () => server().inventory.amount(gameId('rs:wool'));
    const pass = async (ticks: number) => {
        for (const seen of (await time.advance(ticks)).observations) {
            if (seen.type === 'message.ReceiveChatboxMessage') said.push(String(seen.message));
        }
    };
    const seenSheep = async (ids: number[]) =>
        (await player.look(12)).entities.find(entity => entity.type === 'npc' && ids.includes(entity.id ?? -1));
    /** Uses the shears on the sheep; one that got away is walked back to. */
    const shear = async () => {
        server().teleport(sheep.position);
        await pass(3);
        await player.openTab(INVENTORY_TAB);
        await pass(1);
        await player.click(`item:${server().inventory.findIndex(gameId('rs:shears'))}`, 'Use');
        await pass(1);
        const seen = (await seenSheep([BROWN, BROWN_SHORN]))!;
        const row = (await player.menuFor(seen.ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(seen.ref, row.option);
        await pass(6);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 96 });
        const at = { x: 3222, y: 3219 };
        scene.removeNpcsInView(at);
        sheep = await scene.spawnNpc('rs:sheep:1765', at, 'SOUTH');
        scene.placePlayer({ at: { x: 3222, y: 3217 }, inventory: [gameId('rs:shears')] });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('gives wool and stands bald', async () => {
        // It may get away, as sheep do
        for (let tries = 0; tries < 12 && wool() === 0; tries++) {
            await shear();
        }
        expect(wool()).toBe(1);
        expect(said).toContain('You get some wool.');
        expect(await seenSheep([BROWN_SHORN])).toBeDefined();
        expect(await seenSheep([BROWN])).toBeUndefined();
    }, 180_000);

    it('has no more wool for the shears', async () => {
        await shear();
        expect(said).toContain('This sheep has already been shorn.');
        expect(wool()).toBe(1);
    }, 60_000);

    it('grows its wool back', async () => {
        await pass(100);
        expect(await seenSheep([BROWN])).toBeDefined();
    }, 60_000);
});
