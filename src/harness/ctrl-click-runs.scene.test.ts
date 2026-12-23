import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Ctrl held with a click runs the player there though they are set to walk (Jagex's Knowledge Base, 2 November 2006), by the
 * client's own key: on the ground, on the minimap and on a person. Lost City 377 has the rest: the next click without it walks.
 */
describe('Ctrl and a click', () => {
    const CTRL = 82;
    const START = { x: 3222, y: 3218 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const me = () => scene.world.findPlayer(scene.username)!;

    /** The most tiles taken in a tick after a click, and where it ended. */
    const pace = async (click: () => Promise<unknown>, ctrl: boolean) => {
        await player.key(CTRL, ctrl);
        await click();
        let most = 0;
        for (let tick = 0; tick < 14; tick++) {
            const { x, y } = me().position;
            await time.advance(1);
            // Let go once the click is read: a minimap's is in the client's next loop
            await player.key(CTRL, false);
            most = Math.max(most, Math.abs(me().position.x - x), Math.abs(me().position.y - y));
        }
        return most;
    };
    const back = async () => {
        me().teleport(new Position(START.x, START.y, 0));
        await time.advance(3);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 82 });
        scene.placePlayer({ at: START, settings: { runEnabled: false } });
        scene.removeNpcsInView(START);
        await scene.spawnNpc('rs:man', { x: START.x, y: START.y + 9 }, 'SOUTH', { respawn: false });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    beforeEach(back);

    it.each([
        ['the ground', () => player.walkTo(START.x, START.y + 7)],
        ['the minimap', () => player.clickMinimap(START.x, START.y + 7)],
    ])('runs on %s, and the next click without it walks', async (_, click) => {
        expect(await pace(click, true)).toBe(2);
        expect(me().position.y).toBe(START.y + 7);
        await back();
        expect(await pace(click, false)).toBe(1);
    });

    it('runs to a person clicked', async () => {
        const man = async () => (await player.look(12)).entities.find(({ type, name }) => type === 'npc' && name === 'Man')!.ref;
        const talk = async () => player.click(await man(), 'Talk-to');
        expect(await pace(talk, true)).toBe(2);
        me().interfaceState.closeAllSlots();
        await back();
        expect(await pace(talk, false)).toBe(1);
        me().interfaceState.closeAllSlots();
    });

    it('leaves the run setting as it was, spends energy, and does not run on less than a hundredth of it', async () => {
        const sent = jest.spyOn(me().outgoingPackets, 'updateClientConfig');
        me().setRunEnergy(5000);
        await player.key(CTRL, true);
        await player.walkTo(START.x, START.y + 7);
        await time.advance(3);
        expect(me().runEnergy).toBeLessThan(5000);
        await player.key(CTRL, false);
        await time.advance(6);
        expect([me().settings.runEnabled, sent.mock.calls]).toEqual([false, []]);
        await back();
        me().setRunEnergy(50);
        expect(await pace(() => player.walkTo(START.x, START.y + 7), true)).toBe(1);
        sent.mockRestore();
    });
});
