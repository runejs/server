import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

const SHIFT = 81;
const INVENTORY_TAB = 3;
const LOGS = 1511;

/**
 * An admin's shift-click on the minimap sends "move x y" as opcode 246, text ending in a zero byte with no size.
 * The server once read it as the whole buffer, swallowing whatever the client had queued after it, and the session
 * decoded garbage from then on: what the operator and a teammate hit. Here the player teleports and drops an item,
 * twice, then walks: every action must land. Whether two packets share one read is the socket's choice,
 * so the buffer itself is tested in game-server-connection.test.ts.
 */
describe('a command with packets behind it', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = () => scene.world.findPlayer(scene.username)!;
    const logs = () => self().inventory.items.filter(item => item?.itemId === LOGS).length;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 41 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, rights: 'admin', inventory: [LOGS, LOGS, LOGS] });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('teleports the admin and then drops an item, twice over', async () => {
        for (const [x, y] of [
            [3226, 3218],
            [3226, 3222],
        ]) {
            await player.key(SHIFT, true);
            await player.clickMinimap(x, y);
            await time.advance(1);
            await player.key(SHIFT, false);
            await time.advance(1);
            const slot = self().inventory.items.findIndex(item => item?.itemId === LOGS);
            await player.click(`item:${slot}`, 'Drop');
            await time.advance(2);
            expect(self().position.x).toBe(x);
            expect(self().position.y).toBe(y);
        }
        expect(logs()).toBe(1);
        expect(scene.world.findPlayer(scene.username)).not.toBeNull();
    });

    it('stays in step afterwards: an ordinary walk arrives where the client sent it', async () => {
        await player.walkTo(3224, 3222);
        await time.advance(6);
        expect({ x: self().position.x, y: self().position.y }).toEqual({ x: 3224, y: 3222 });
    });
});
