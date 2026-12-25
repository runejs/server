import { gameId } from '@engine/config/item-keys';
import type { OwnedHouse } from '@plugins/skills/construction/owned-house';
import { piecesOf } from '@plugins/skills/construction/rooms';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome, GARDEN } from './util/at-home';

/** A house's costume room through the client: a set put away and taken out, what is not there in the shade, and nothing of it lost with the furniture. */
describe("a house's costume room", () => {
    // Its only doorway is in the south, where the garden is
    const ROOM = { x: 0, y: 1 };
    const Case = { shut: 18778, open: 18779 };
    const Rack = { oak: 18766 };
    const Screen = { widget: 467, title: 225, line: 56, shade: 166 };
    const ROBES = ['rs:initiate_sallet', 'rs:initiate_hauberk', 'rs:initiate_cuisse'];
    /** Temple Knight initiate armour's row on the list. */
    const INITIATE = 9;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;

    const house = (): OwnedHouse => home.self.savedMetadata.house;
    const held = (): number[] => ROBES.map(key => home.held(key));
    const widget = async (child: number) =>
        (await player.interfaces()).widgets.screen!.find(({ id }) => id === ((Screen.widget << 16) | child));
    const search = async (): Promise<void> => {
        await home.use(Case.open, 'Search');
        await home.until(async () => (await home.screen()) === Screen.widget);
        await time.advance(1);
    };

    /** Down the list, and there. */
    const pressInitiate = async (): Promise<void> => {
        const child = Screen.line + 2 * INITIATE;
        await player.scroll(`widget:${(Screen.widget << 16) | child}`);
        await home.press(Screen.widget, child);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1912 });
        scene.placePlayer({
            at: { x: 2953, y: 3224 },
            skills: { construction: 60 },
            inventory: [{ itemId: gameId('rs:coins'), amount: 200_000 }, ...ROBES.map(key => gameId(key)), gameId('rs:obsidian_cape')],
        });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        await home.settle(
            [{ kind: 'costume_room', ...ROOM, turn: 0, pieces: { armour_case: 'oak_armour_case', cape_rack: 'oak_cape_rack' } }],
            true,
        );
        await home.standIn(ROOM, { x: 3, y: 5 });
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens its case, and has a set of armour put into it whole', async () => {
        await home.use(Case.shut, 'Open');
        await home.until(async () => (await home.see(Case.open)).length === 1);
        await search();
        expect((await widget(Screen.title))?.text).toBe('Armour case');
        expect((await widget(Screen.shade + 2 * INITIATE))?.visible).toBe(true);
        await pressInitiate();
        expect(held()).toEqual([0, 0, 0]);
        expect(house().rooms[1].kept).toEqual({ armour_case: { initiate: ROBES } });
        expect((await widget(Screen.shade + 2 * INITIATE))?.visible ?? false).toBe(false);
    });

    it('keeps its case, and itself, until everything is out', async () => {
        await player.walkTo(GARDEN.x + 3, GARDEN.y + 13);
        await time.advance(2);
        await home.use(Case.open, 'Close');
        await home.until(async () => (await home.see(Case.shut)).length === 1);
        await home.use(Case.shut, 'Remove');
        await time.advance(3);
        await home.says('You need to take everything out of it first.');
        expect(house().rooms[1].pieces.armour_case).toBe('oak_armour_case');
    });

    it('gives the set back, and then can be taken out', async () => {
        await home.use(Case.shut, 'Open');
        await home.until(async () => (await home.see(Case.open)).length === 1);
        await search();
        await pressInitiate();
        expect(held()).toEqual([1, 1, 1]);
        await player.walkTo(GARDEN.x + 3, GARDEN.y + 13);
        await time.advance(2);
        await home.use(Case.open, 'Close');
        await home.until(async () => (await home.see(Case.shut)).length === 1);
        await home.use(Case.shut, 'Remove');
        await home.choose('Yes');
        await time.advance(2);
        expect(house().rooms[1].pieces).toEqual({ cape_rack: 'oak_cape_rack' });
        expect(held()).toEqual([1, 1, 1]);
    });

    it('has a rack for the capes', async () => {
        await home.use(Rack.oak, 'Search');
        await home.until(async () => (await home.screen()) === Screen.widget);
        await time.advance(1);
        await home.press(Screen.widget, Screen.line);
        expect(home.held('rs:obsidian_cape')).toBe(0);
        expect(house().rooms[1].kept!.cape_rack).toEqual({ obsidian_cape: ['rs:obsidian_cape'] });
    });

    it('has a magic wardrobe that creaks as it is opened, and stands open a tick later', async () => {
        await home.settle([{ kind: 'costume_room', ...ROOM, turn: 0, pieces: { magic_wardrobe: 'oak_wardrobe' } }]);
        await home.standIn(ROOM, { x: 3, y: 5 });
        const [shut] = piecesOf('costume_room', 'magic_wardrobe')[0].objects;
        const moves = jest.spyOn(home.self, 'playAnimation');
        const heard = await home.hears(async () => {
            await home.use(shut, 'Open');
            await home.until(async () => (await home.see(shut + 1)).length === 1);
        });
        // door_open, and human_openchest
        expect(heard).toEqual([{ id: 62, delay: 15 }]);
        expect(moves.mock.calls.map(([animation]) => animation)).toContain(536);
        moves.mockRestore();
        await home.use(shut + 1, 'Close');
        await home.until(async () => (await home.see(shut)).length === 1);
    });
});
