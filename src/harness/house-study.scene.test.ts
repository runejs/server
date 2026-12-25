import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';

/** A furnished study, bedroom and formal garden through the client: a spell put into clay and broken, a staff turned, another look, and the time. */
describe("a house's study and bedroom", () => {
    const STUDY = { x: 0, y: 1 };
    const BEDROOM = { x: 0, y: 2 };
    const LECTERN = { screen: 400, sapphire: 11, camelot: 5, house: 14 };
    const HAIR = { screen: 204, confirm: 98, firstStyle: 134, firstColour: 122 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1908 });
        scene.placePlayer({
            at: { x: 2953, y: 3224 },
            skills: { magic: 50, construction: 60 },
            inventory: [
                { itemId: gameId('rs:cosmic_rune'), amount: 2 },
                { itemId: gameId('rs:water_rune'), amount: 102 },
                gameId('rs:soft_clay'),
                gameId('rs:soft_clay'),
                gameId('rs:sapphire_ring'),
                gameId('rs:staff_of_air'),
                gameId('rs:fire_battlestaff'),
                gameId('rs:mystic_fire_staff'),
            ],
        });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        await home.settle([
            {
                kind: 'study',
                ...STUDY,
                turn: 0,
                pieces: {
                    lectern: 'teak_eagle_lectern',
                    crystal_ball: 'elemental_sphere',
                    telescope: 'teak_telescope',
                    wall_chart: 'infernal_chart',
                },
            },
            {
                kind: 'bedroom',
                ...BEDROOM,
                turn: 0,
                pieces: {
                    dresser: 'mahogany_dresser',
                    wardrobe: 'gilded_wardrobe',
                    clock: 'oak_clock',
                    bed: '4_poster',
                    rug: 'opulent_rug',
                },
            },
            {
                kind: 'formal_garden',
                x: 1,
                y: 0,
                turn: 0,
                pieces: { centrepiece: 'posh_fountain', hedging: 'topiary_hedge', fencing: 'picket_fence', big_plant_1: 'roses' },
            },
        ]);
        await home.standIn(STUDY, { x: 3, y: 4 });
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('puts a spell into clay for its runes, over and over until there is no more, with its experience', async () => {
        const before = home.self.skills.magic.exp;
        await home.use(13645, 'Study');
        await home.until(async () => (await home.screen()) === LECTERN.screen);
        // The teak eagle has no way home: the screen has it dark, and nothing comes of it
        await home.press(LECTERN.screen, LECTERN.house);
        expect(await home.screen()).toBe(LECTERN.screen);
        const heard = await home.hears(async () => {
            await home.press(LECTERN.screen, LECTERN.sapphire);
            await time.advance(14);
        });
        // wave_wand, a tablet each
        expect(heard.filter(({ id }) => id === 228)).toHaveLength(2);
        expect(['rs:enchant_sapphire', 'rs:soft_clay', 'rs:cosmic_rune', 'rs:water_rune'].map(key => home.held(key))).toEqual([
            2, 0, 0, 100,
        ]);
        expect(home.self.skills.magic.exp - before).toBe(35);
    });

    it('has the spell broken out of the clay again, without experience', async () => {
        const before = home.self.skills.magic.exp;
        await player.click(`item:${home.self.inventory.findIndex('rs:enchant_sapphire')}`, 'Break');
        await time.advance(3);
        expect(['rs:enchant_sapphire', 'rs:sapphire_ring', 'rs:ring_of_recoil'].map(key => home.held(key))).toEqual([1, 0, 1]);
        expect(home.self.skills.magic.exp).toBe(before);
        // With nothing left to enchant it stays whole
        await player.click(`item:${home.self.inventory.findIndex('rs:enchant_sapphire')}`, 'Break');
        await time.advance(3);
        expect(home.held('rs:enchant_sapphire')).toBe(1);
    });

    it('turns a plain staff for nothing, a battlestaff for a hundred runes, and a mystic one not at all', async () => {
        await home.useOn('rs:staff_of_air', 13660, 3);
        await home.choose('Water');
        await time.advance(3);
        expect(['rs:staff_of_air', 'rs:staff_of_water', 'rs:water_rune'].map(key => home.held(key))).toEqual([0, 1, 100]);
        await home.useOn('rs:fire_battlestaff', 13660, 3);
        await home.choose('Water');
        await time.advance(3);
        expect(['rs:fire_battlestaff', 'rs:water_battlestaff', 'rs:water_rune'].map(key => home.held(key))).toEqual([0, 1, 0]);
        await home.useOn('rs:mystic_fire_staff', 13660);
        expect(await home.chat()).toContain('This staff needs a stronger crystal ball.');
        expect(home.held('rs:mystic_fire_staff')).toBe(1);
    });

    it('cuts hair at the dresser, in the colours that dresser has', async () => {
        await home.standIn(BEDROOM, { x: 3, y: 5 });
        await home.use(13167, 'Preen');
        await home.choose('Haircut');
        await home.until(async () => (await home.screen()) === HAIR.screen);
        await home.press(HAIR.screen, HAIR.firstStyle + 2);
        await home.press(HAIR.screen, HAIR.firstColour + 11);
        expect(await home.chat()).toContain('You need a better dresser for that.');
        await home.press(HAIR.screen, HAIR.firstColour + 4);
        await home.press(HAIR.screen, HAIR.confirm);
        expect(home.self.appearance).toMatchObject({ head: 2, hairColor: 4 });
        expect(await home.screen()).toBeNull();
    });

    it('has other shoes in the wardrobe, and the time on the clock', async () => {
        await home.use(13161, 'Change-clothes');
        await home.choose('Shoes');
        await home.until(async () => (await home.screen()) === 200);
        await home.press(200, 98);
        await home.press(200, 89);
        expect(home.self.appearance.feetColor).toBe(2);
        await home.use(13169, 'Read');
        await time.advance(4);
        const { widgets } = await player.interfaces();
        const said = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].map(({ text }) => text ?? '').join(' ');
        expect(said).toMatch(/It's .*Rune/);
    });

    it('has a fountain, hedges, fences and flowers in the formal garden', async () => {
        await home.standIn({ x: 0, y: 0 }, { x: 6, y: 4 });
        expect(await home.see(13480)).toHaveLength(1);
        expect(await home.see(13453)).toHaveLength(20);
        expect(await home.see(13465, 13466, 13467)).toHaveLength(20);
        expect(await home.see(13445)).toHaveLength(2);
        expect(await home.see(15368, 15369, 15370, 15373, 15374)).toEqual([]);
    });
});
