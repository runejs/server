import { Scene } from './scene';
import type { Lockstep } from './time';
import { IslandPlayer } from './util/island-player';

/** Someone on Tutorial Island who is not in the tutorial is answered by its scenery, and changes nothing there. */
describe('a visitor to Tutorial Island', () => {
    let scene: Scene;
    let island: IslandPlayer;
    let said: string[];
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 111, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3122, y: 3122 } });
        const begun = await scene.begin();
        time = begun.time;
        island = new IslandPlayer(scene, begun.player, time);
        await time.advance(2);
        const packets = island.self.outgoingPackets;
        const send = packets.chatboxMessage.bind(packets);
        packets.chatboxMessage = (message: string) => {
            said.push(message);
            send(message);
        };
    }, 240_000);

    beforeEach(() => {
        said = [];
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('can use the bank, which has no coins for them', async () => {
        await island.click(3045, 'Use', ['Yes.'], 25);
        expect(island.self.interfaceState.findWidget(12)).not.toBeNull();
        expect(island.self.bank.items.filter(Boolean)).toEqual([]);
        island.self.interfaceState.closeAllSlots();
    });

    it.each([
        ['a rock', 3042, 'Mine', { x: 3084, y: 9502 }],
        ['the range', 3039, 'Use', { x: 3075, y: 3083 }],
        ['an oak', 3037, 'Chop down', { x: 3066, y: 3070 }],
    ])('is told that nothing comes of %s', async (_, object, option, at) => {
        island.self.teleport(island.self.position.copy().setX(at.x).setY(at.y));
        await time.advance(4);
        await island.click(object, option, [], 20);
        expect(said).toContain('Nothing interesting happens.');
        expect(island.step).toBeUndefined();
        expect(await island.instructions()).toBe('');
    });
});
