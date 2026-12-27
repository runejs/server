import { gameId } from '@engine/config/item-keys';
import type { SkillName } from '@engine/world/actor/skills';
import type { OwnedHouse } from '@plugins/skills/construction/owned-house';
import { takeItems } from '@plugins/travel/fare';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';

/** A house's workshop through the client: tools for the taking, a chair made in a pack and put up next door, clockwork, and old things mended. */
describe("a house's workshop", () => {
    const WORKSHOP = { x: 0, y: 1 };
    const PARLOUR = { x: 0, y: 2 };
    const Bench = { work: 13705, clock: 13711, tools: 13699, moreTools: 13700, armour: 13715, plain: 13713 };
    const Screen = { kinds: 397, chairs: 111 };
    const SEATED = 4107;
    const WORN_HELM = gameId('rs:dharoks_helm_50');

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;

    const xp = (skill: SkillName): number => home.self.skills.get(skill).exp;
    const house = (): OwnedHouse => home.self.savedMetadata.house;
    const give = (key: string, amount = 1): void => {
        for (let more = 0; more < amount; more++) {
            expect(home.self.giveItem(key)).toBeTruthy();
        }
    };
    const bySpot = async (tile: { x: number; y: number }): Promise<void> => home.standIn(WORKSHOP, tile);
    const pick = (place: number): Promise<void> => home.pick(396, place);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1911 });
        scene.placePlayer({
            at: { x: 2953, y: 3224 },
            skills: { construction: 50, crafting: 40, smithing: 50, fletching: 99 },
            inventory: [gameId('rs:hammer'), gameId('rs:saw')],
        });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        await home.settle(
            [
                {
                    kind: 'workshop',
                    ...WORKSHOP,
                    turn: 0,
                    pieces: {
                        workbench: 'oak_workbench',
                        clockmaking: 'crafting_table_3',
                        tools_1: 'tool_store_1',
                        repair: 'armour_stand',
                    },
                },
                { kind: 'parlour', ...PARLOUR, turn: 0, pieces: {} },
            ],
            true,
        );
        await bySpot({ x: 3, y: 4 });
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has tools in its store, and more once that is made larger', async () => {
        await home.use(Bench.tools, 'Search');
        await home.choose('Chisel');
        await time.advance(1);
        expect(home.held('rs:chisel')).toBe(1);
        give('rs:oak_plank', 2);
        await bySpot({ x: 3, y: 1 });
        await home.use(Bench.tools, 'Upgrade');
        await home.until(() => house().rooms[1].pieces.tools_1 === 'tool_store_2');
        await time.advance(3);
        expect(home.held('rs:oak_plank')).toBe(0);
        await home.use(Bench.moreTools, 'Search');
        await home.choose('Spade');
        await time.advance(1);
        expect(home.held('rs:spade')).toBe(1);
    });

    it('has a chair made at its bench, for what it takes to build one, up to what the bench is good for', async () => {
        give('rs:oak_plank', 2);
        const before = xp('construction');
        await home.use(Bench.work, 'Work-at');
        await home.until(async () => (await home.screen()) === Screen.kinds);
        await home.press(Screen.kinds, Screen.chairs);
        // The fourth row's picture is the seventh place: the oak chair
        await pick(6);
        await home.until(() => home.held('rs:oak_chair:8502') === 1);
        expect(xp('construction') - before).toBe(120);
        expect(home.held('rs:oak_plank')).toBe(0);
        await time.advance(2);
        expect((await player.look(0)).self.animation).toBe(SEATED);

        give('rs:mahogany_plank', 2);
        await home.use(Bench.work, 'Work-at');
        await home.until(async () => (await home.screen()) === Screen.kinds);
        await home.press(Screen.kinds, Screen.chairs);
        // The seventh, of level 50, past an oak bench
        await pick(5);
        await time.advance(5);
        expect(await home.chat()).toContain('You cannot make this with this workbench.');
        expect(home.held('rs:mahogany_plank')).toBe(2);
        takeItems(home.self, gameId('rs:mahogany_plank'), 2);
    });

    it('puts the chair up in the parlour out of its pack, which teaches nothing', async () => {
        const before = xp('construction');
        await home.standIn(PARLOUR, { x: 3, y: 3 });
        await home.useOn('rs:oak_chair:8502', 15411, 12);
        expect(house().rooms[2].pieces).toEqual({ chair_2: 'oak_chair' });
        expect(await home.see(13584)).toHaveLength(1);
        expect(home.held('rs:oak_chair:8502')).toBe(0);
        expect(xp('construction')).toBe(before);
    });

    it('has a clockwork soldier made of a bar and a plank', async () => {
        await bySpot({ x: 3, y: 4 });
        give('rs:steel_bar');
        give('rs:plank');
        const before = xp('crafting');
        await home.use(Bench.clock, 'Craft');
        await home.choose('Clockwork Mechanism');
        await home.until(() => home.held('rs:clockwork') === 1);
        expect(home.held('rs:steel_bar')).toBe(0);
        await time.advance(2);
        // Without its plank
        expect(takeItems(home.self, gameId('rs:plank'), 1)).toBeTruthy();
        await home.use(Bench.clock, 'Craft');
        await home.choose('Clockwork Devices');
        await home.choose('Clockwork Soldier');
        await home.says('To make that you need a wood plank and a clockwork mechanism.');
        await home.choose('Click here to continue');
        give('rs:plank');
        await time.advance(2);
        await home.use(Bench.clock, 'Craft');
        await home.choose('Clockwork Devices');
        await home.choose('Clockwork Soldier');
        await home.until(() => home.held('rs:toy_soldier') === 1);
        expect([home.held('rs:clockwork'), home.held('rs:plank')]).toEqual([0, 0]);
        expect(xp('crafting') - before).toBe(45);
    });

    it('mends arrows at the stand, or breaks them, and never doubles one', async () => {
        const ARROWS = ['rs:iron_arrow', 'rs:bronze_arrow', 'rs:steel_arrow', 'rs:headless_arrow', 'rs:mithril_arrow'];
        await bySpot({ x: 5, y: 4 });
        give('rs:broken_arrow', 3);
        await time.advance(1);
        const before = xp('fletching');
        for (let left = 2; left >= 0; left--) {
            // hammering_3
            expect(await home.hears(() => home.useOn('rs:broken_arrow', Bench.armour))).toEqual([{ id: 2104, delay: 0 }]);
            expect(await home.box()).toMatch(/You repair the arrow and find it is an? \w+ arrow\.|The arrow breaks beyond repair\./);
            await home.choose('Click here to continue');
            expect(home.held('rs:broken_arrow')).toBe(left);
        }
        const mended = ARROWS.reduce((sum, key) => sum + home.held(key), 0);
        expect(mended).toBeGreaterThan(0);
        expect(xp('fletching') - before).toBe(8 * mended);
    });

    it('says of what cannot be mended that it cannot, and keeps armour for the stand', async () => {
        await bySpot({ x: 5, y: 4 });
        await home.useOn('rs:hammer', Bench.armour);
        await home.says("That can't be repaired.");
        await home.settle([{ kind: 'workshop', ...WORKSHOP, turn: 0, pieces: { repair: 'repair_bench' } }]);
        await bySpot({ x: 5, y: 4 });
        give('rs:damaged_armour');
        await time.advance(1);
        await home.useOn('rs:damaged_armour', Bench.plain);
        await home.says('You need an armour repair stand to repair armour.');
        expect(home.held('rs:damaged_armour')).toBe(1);
        await home.settle([{ kind: 'workshop', ...WORKSHOP, turn: 0, pieces: { repair: 'armour_stand' } }]);
        await bySpot({ x: 5, y: 4 });
    });

    it('mends Barrows armour for less than a smith asks, and only once it is paid', async () => {
        home.self.inventory.add({ itemId: WORN_HELM, amount: 1, data: { durability: 500 } });
        await time.advance(1);
        await home.useOn(WORN_HELM, Bench.armour);
        await home.choose('Click here to continue');
        await home.choose('Yes, please');
        await home.says("You can't afford that.");
        expect(home.held(WORN_HELM)).toBe(1);
        // 500 points of 60 coins, a quarter off at level 50
        home.self.giveItem({ itemId: gameId('rs:coins'), amount: 22_501 });
        await time.advance(1);
        await home.useOn(WORN_HELM, Bench.armour);
        await home.choose('Click here to continue');
        await home.choose('Yes, please');
        await time.advance(2);
        expect(home.held('rs:coins')).toBe(1);
        expect([home.held(WORN_HELM), home.held('rs:dharoks_helm')]).toEqual([0, 1]);
    });
});
