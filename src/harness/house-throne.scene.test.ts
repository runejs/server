import { gameId } from '@engine/config/item-keys';
import type { OwnedHouse } from '@plugins/skills/construction/owned-house';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';

/** A house's throne room through the client: a floor of its style laid, two thrones of one spot, and sat upon. */
describe("a house's throne room", () => {
    const ROOM = { x: 0, y: 1 };
    const FLOOR = { hotspot: 15427, laid: 13689 };
    const THRONE = 13665;
    const SEATED = 4111;
    const PLANK = 'rs:mahogany_plank';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;

    const house = (): OwnedHouse => home.self.savedMetadata.house;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1918 });
        scene.placePlayer({
            at: { x: 2953, y: 3224 },
            skills: { construction: 61 },
            inventory: [gameId('rs:hammer'), gameId('rs:saw'), ...Array.from({ length: 5 }, () => gameId(PLANK))],
        });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        await home.settle([{ kind: 'throne_room', ...ROOM, turn: 0, pieces: { throne: 'oak_throne' } }], true);
        await home.standIn(ROOM, { x: 3, y: 2 });
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has its floor laid all at once', async () => {
        expect(await home.see(FLOOR.hotspot)).toHaveLength(4);
        await home.use(FLOOR.hotspot, 'Build');
        await home.until(async () => (await home.screen()) === 394);
        const shown = (await player.interfaces()).widgets.screen!.find(({ id }) => id === ((394 << 16) | 106))!;
        await player.click(shown.items!.find(({ slot }) => slot === 0)!.ref, 'Build');
        await home.until(() => house().rooms[1].pieces.floor === 'floor_decoration');
        await time.advance(2);
        expect(await home.see(FLOOR.laid)).toHaveLength(4);
        expect(home.held(PLANK)).toBe(0);
    });

    it('has two thrones, and its owner on one of them', async () => {
        expect(await home.see(THRONE)).toHaveLength(2);
        await home.use(THRONE, 'Sit-on');
        await time.advance(3);
        expect((await player.look(0)).self.animation).toBe(SEATED);
        const { y } = home.self.position;
        expect((await home.see(THRONE)).some(({ at }) => at.y === y && at.x === home.self.position.x)).toBe(true);
    });
});
