import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { OwnedHouse } from '@plugins/skills/construction/owned-house';
import { arriveHome } from '@plugins/skills/construction/visits';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** A furnished kitchen and dining room through the client: tea from the shelf to the cup, the barrel, the bench, and nothing of it taken out. */
describe("a house's kitchen", () => {
    const OUTSIDE = new Position(2953, 3224, 0);
    const [KETTLE, FULL, HOT] = ['rs:kettle', 'rs:full_kettle', 'rs:hot_kettle'].map(key => gameId(key));

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string | number): number => self().inventory.amount(typeof key === 'string' ? gameId(key) : key);
    const chat = async (): Promise<string[]> => (await player.look(0)).chat.map(({ text }) => text);
    const see = async (id: number): Promise<EntityView[]> =>
        (await player.look(15)).entities.filter(entity => entity.type === 'object' && entity.id === id);
    const use = async (id: number, option: string): Promise<void> => {
        const [target] = await see(id);
        if (!target) {
            throw new Error(`No object ${id} in sight`);
        }
        await clickInView(player, time, target.ref, option);
    };
    const useOn = async (item: string | number, id: number): Promise<void> => {
        await player.click(`item:${self().inventory.findIndex(item)}`, 'Use');
        const { row } = { row: (await see(id))[0] };
        const { menu } = await player.menuFor(row.ref);
        await player.click(row.ref, menu.find(({ option }) => option.startsWith('Use'))!.option);
        await time.advance(5);
    };
    const choose = async (option: string, ticks = 8): Promise<void> => {
        for (let tick = 0; tick < ticks; tick++) {
            await time.advance(1);
            const { widgets } = await player.interfaces();
            const line = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].find(({ visible, text }) => visible && text === option);
            if (line) {
                await player.click(line.ref);
                await time.advance(1);
                return;
            }
        }
        throw new Error(`Nobody offers "${option}"`);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1907 });
        scene.placePlayer({ at: OUTSIDE, skills: { cooking: 20, construction: 50 } });
        ({ player, time } = await scene.begin());
        self().savedMetadata.house = {
            town: 'rimmington',
            style: 'basic_wood',
            rooms: [
                { kind: 'garden', x: 0, y: 0, level: 0, turn: 1, pieces: { centrepiece: 'exit_portal' } },
                {
                    kind: 'kitchen',
                    x: 0,
                    y: 1,
                    level: 0,
                    turn: 0,
                    pieces: { sink: 'sink', shelves: 'oak_shelves_2', stove: 'steel_range', larder: 'teak_larder', barrel: 'cider_barrel' },
                },
                { kind: 'dining_room', x: -1, y: 1, level: 0, turn: 0, pieces: { bench_1: 'oak_bench', table: 'oak_dining_table' } },
            ],
        } satisfies OwnedHouse;
        arriveHome(self(), false);
        await time.advance(3);
        // Into the kitchen, whose tiles lie north of the garden's
        self().teleport(new Position(6448 + 4, 6456 + 5, 0), true, true);
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has crockery on its shelves and food in its larder, as much as one likes', async () => {
        await use(13549, 'Search');
        await choose('Kettle');
        await use(13549, 'Search');
        await choose('Teapot');
        await use(13556, 'Search');
        await choose('Porcelain cup');
        await use(13549, 'Search');
        await choose('Beer glass');
        await use(13549, 'Search');
        await choose('More');
        await choose('Pie dish');
        await use(13567, 'Search');
        await choose('Tea Leaves');
        expect(
            ['rs:kettle', 'rs:teapot:7714', 'rs:porcelain_cup:7732', 'rs:beer_glass:7742', 'rs:pie_dish', 'rs:tea_leaves'].map(held),
        ).toEqual([1, 1, 1, 1, 1, 1]);
    });

    it('fills a kettle at the sink, boils it on the range, and gives it back when it has boiled', async () => {
        await useOn(KETTLE, 13563);
        expect(held(FULL)).toBe(1);
        await useOn(FULL, 13539);
        expect(await see(13540)).toHaveLength(1);
        await use(13540, 'Take-kettle');
        await time.advance(3);
        expect(await chat()).toContain('The kettle has not boiled yet.');
        await time.advance(18);
        expect(await chat()).toContain('The kettle boils.');
        await use(13540, 'Take-kettle');
        await time.advance(3);
        expect([held(FULL), held(HOT)]).toEqual([0, 1]);
        expect(await see(13539)).toHaveLength(1);
    });

    it('fills a glass at the barrel', async () => {
        await useOn('rs:beer_glass:7742', 13569);
        expect(held('rs:cider:7752')).toBe(1);
    });

    it('has benches to sit on', async () => {
        await use(13301, 'Sit-on');
        await time.advance(8);
        const seats = await see(13301);
        expect(seats.map(({ at: { x, y } }) => `${x},${y}`)).toContain(`${self().position.x},${self().position.y}`);
        const { x, y } = self().position;
        await player.walkTo(x - 1, y - 1);
        await time.advance(4);
        expect(self().position.x === x && self().position.y === y).toBe(false);
    });

    it('keeps its crockery: outside, the pie dish is all that is left', async () => {
        self().teleport(new Position(3222, 3218, 0));
        await time.advance(3);
        expect(
            self()
                .inventory.items.filter(Boolean)
                .map(item => item!.itemId),
        ).toEqual([gameId('rs:pie_dish')]);
    });
});
