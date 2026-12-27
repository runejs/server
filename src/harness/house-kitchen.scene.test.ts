import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { takeItems } from '@plugins/travel/fare';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';

/** A furnished kitchen and dining room through the client: tea from the shelf to the cup, the barrel, the bench, and nothing of it taken out. */
describe("a house's kitchen", () => {
    const PICK = 2581;
    const [KETTLE, FULL, HOT] = ['rs:kettle', 'rs:full_kettle', 'rs:hot_kettle'].map(key => gameId(key));

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1907 });
        scene.placePlayer({ at: { x: 2953, y: 3224 }, skills: { cooking: 20, construction: 50 } });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        await home.settle([
            {
                kind: 'kitchen',
                x: 0,
                y: 1,
                turn: 0,
                pieces: { sink: 'sink', shelves: 'oak_shelves_2', stove: 'steel_range', larder: 'teak_larder', barrel: 'cider_barrel' },
            },
            { kind: 'dining_room', x: -1, y: 1, turn: 0, pieces: { bench_1: 'oak_bench', table: 'oak_dining_table' } },
        ]);
        await home.standIn({ x: 0, y: 1 }, { x: 4, y: 5 });
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has crockery on its shelves and food in its larder, as much as one likes', async () => {
        await home.use(13549, 'Search');
        await home.choose('Kettle');
        await home.use(13549, 'Search');
        await home.choose('Teapot');
        await home.use(13556, 'Search');
        await home.choose('Porcelain cup');
        await home.use(13549, 'Search');
        await home.choose('Beer glass');
        await home.use(13549, 'Search');
        await home.choose('More');
        await home.choose('Pie dish');
        // Nothing till something is taken, and then a sound to it
        expect(await home.hears(() => home.use(13567, 'Search'))).toEqual([]);
        expect(await home.hears(() => home.choose('Tea Leaves'))).toEqual([{ id: PICK, delay: 0 }]);
        await home.use(13567, 'Search');
        await home.choose('Pot of Flour');
        expect(home.held('rs:pot_of_flour')).toBe(1);
        await home.says('You take some flour.');
        // Of the tea leaves nothing was said
        expect((await home.chat()).filter(line => line.startsWith('You take'))).toHaveLength(1);
        takeItems(home.self, gameId('rs:pot_of_flour'), 1);
        expect(
            ['rs:kettle', 'rs:teapot:7714', 'rs:porcelain_cup:7732', 'rs:beer_glass:7742', 'rs:pie_dish', 'rs:tea_leaves'].map(key =>
                home.held(key),
            ),
        ).toEqual([1, 1, 1, 1, 1, 1]);
    });

    it('fills a kettle at the sink, boils it on the range, and gives it back when it has boiled', async () => {
        await home.useOn(KETTLE, 13563);
        expect(home.held(FULL)).toBe(1);
        await home.useOn(FULL, 13539);
        expect(await home.see(13540)).toHaveLength(1);
        await home.use(13540, 'Take-kettle');
        await time.advance(3);
        expect(await home.chat()).toContain('The kettle has not boiled yet.');
        // poh_boil
        expect(await home.hears(() => time.advance(18))).toEqual([{ id: 935, delay: 0 }]);
        expect(await home.chat()).toContain('The kettle boils.');
        await home.use(13540, 'Take-kettle');
        await time.advance(3);
        expect([home.held(FULL), home.held(HOT)]).toEqual([0, 1]);
        expect(await home.see(13539)).toHaveLength(1);
    });

    it('fills a glass at the barrel', async () => {
        // tap_fill
        expect(await home.hears(() => home.useOn('rs:beer_glass:7742', 13569))).toEqual([{ id: 2609, delay: 0 }]);
        await home.says('You fill the glass with cider.');
        expect(home.held('rs:cider:7752')).toBe(1);
    });

    it('has benches to sit on', async () => {
        await home.use(13301, 'Sit-on');
        const seats = await home.see(13301);
        await home.until(() => seats.some(({ at }) => at.x === home.self.position.x && at.y === home.self.position.y));
        await time.advance(1);
        const { x, y } = home.self.position;
        await player.walkTo(x - 1, y - 1);
        await time.advance(4);
        expect(home.self.position.x === x && home.self.position.y === y).toBe(false);
    });

    it('keeps its crockery: outside, the pie dish is all that is left', async () => {
        home.self.teleport(new Position(3222, 3218, 0));
        await time.advance(3);
        expect(home.self.inventory.items.filter(Boolean).map(item => item!.itemId)).toEqual([gameId('rs:pie_dish')]);
    });
});
