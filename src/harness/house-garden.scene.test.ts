import { gameId } from '@engine/config/item-keys';
import type { OwnedHouse } from '@plugins/skills/construction/owned-house';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';

/** A house's garden through the client: a plant set out of its bag and watered (OSRS, rsprox 3275 and 2855, 126 times). */
describe("a house's garden", () => {
    const GARDEN_ROOM = { x: 0, y: 0 };
    const PLACE = 15366;
    const PLANT = 13431;
    const WATERS = 2293;
    const DROPS = 410;
    const SPLASH = 2446;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;

    const house = (): OwnedHouse => home.self.savedMetadata.house;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2559 });
        scene.placePlayer({
            at: { x: 2953, y: 3224 },
            skills: { construction: 10, farming: 10 },
            inventory: [gameId('rs:bagged_plant_1'), gameId('rs:watering_can_3')],
        });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        await home.settle([], true);
        await home.standIn(GARDEN_ROOM, { x: 3, y: 1 });
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has a plant watered as it is set, heard and seen, for as much Farming as Construction', async () => {
        const { skills } = home.self;
        const before = [skills.construction.exp, skills.farming.exp];
        const plays = jest.spyOn(home.self, 'playAnimation');
        const shows = jest.spyOn(home.self, 'playGraphics');
        const heard = await home.hears(async () => {
            await home.use(PLACE, 'Build');
            await home.pick(396, 0);
            await home.until(async () => (await home.see(PLANT)).length > 0);
        });
        expect(heard).toEqual([{ id: SPLASH, delay: 0 }]);
        expect(plays.mock.calls).toEqual([[WATERS]]);
        expect(shows.mock.calls).toEqual([[expect.objectContaining({ id: DROPS, height: 92 })]]);
        expect(house().rooms[0].pieces.small_plant_1).toBe('plant');
        expect([skills.construction.exp - before[0], skills.farming.exp - before[1]]).toEqual([31, 31]);
        expect([home.held('rs:bagged_plant_1'), home.held('rs:watering_can_2')]).toEqual([0, 1]);
    });
});
