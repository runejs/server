import { gameId } from '@engine/config/item-keys';
import type { OwnedHouse } from '@plugins/skills/construction/owned-house';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome } from './util/at-home';

/** A house's chapel through the client: whose it is by its icon, its burners lit and gone out, and bones offered on its altar for more. */
describe("a house's chapel", () => {
    const CHAPEL = { x: 0, y: 1 };
    const Altar = { saradomin: 13188, guthix: 13190 };
    const Burner = { cold: 13208, lit: 13209 };
    const BONES = 'rs:bones_big';
    const BIG_BONES_XP = 15;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;

    const house = (): OwnedHouse => home.self.savedMetadata.house;
    const prayer = (): number => home.self.skills.get('prayer').exp;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1914 });
        scene.placePlayer({
            at: { x: 2953, y: 3224 },
            skills: { construction: 60, prayer: 40 },
            inventory: [
                ...['rs:hammer', 'rs:saw', 'rs:oak_plank', 'rs:oak_plank', 'rs:tinderbox', 'rs:marrentill', 'rs:marrentill'].map(key =>
                    gameId(key),
                ),
                ...Array.from({ length: 4 }, () => gameId(BONES)),
            ],
        });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        await home.settle(
            [
                {
                    kind: 'chapel',
                    ...CHAPEL,
                    turn: 0,
                    pieces: { altar: 'mahogany_altar', lamps: 'incense_burners', musical: 'windchimes', windows: 'stained_glass' },
                },
            ],
            true,
        );
        await home.standIn(CHAPEL, { x: 3, y: 3 });
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("is Saradomin's until it has another's icon", async () => {
        expect(await home.see(Altar.saradomin)).toHaveLength(1);
        expect((await home.see(13259)).length).toBeGreaterThan(0);
        await home.use(15269, 'Build');
        // The third row's picture is the fifth place
        await home.pick(396, 4);
        await home.until(() => house().rooms[1].pieces.icon === 'guthix_symbol');
        await time.advance(3);
        expect(await home.see(Altar.guthix)).toHaveLength(1);
        expect(await home.see(Altar.saradomin, 13259)).toEqual([]);
        expect((await home.see(13257)).length).toBeGreaterThan(0);
    });

    it('is prayed in', async () => {
        home.self.skills.prayer.level = 3;
        await home.use(Altar.guthix, 'Pray');
        await home.until(() => home.self.skills.prayer.level === 40);
    });

    it('has bones offered for the more the better its altar, and with its burners lit', async () => {
        const before = prayer();
        const moves = jest.spyOn(home.self, 'playAnimation');
        await home.useOn(BONES, Altar.guthix, 3);
        // human_bone_sacrifice
        await home.until(() => moves.mock.calls.some(([animation]) => animation === 3705));
        moves.mockRestore();
        await time.advance(6);
        // Two offered by now, one after the other; a step ends it
        await home.standIn(CHAPEL, { x: 3, y: 3 });
        const offered = 4 - home.held(BONES);
        expect(offered).toBeGreaterThanOrEqual(1);
        expect(prayer() - before).toBeCloseTo(offered * BIG_BONES_XP * 1.5);
        expect(await home.chat()).toContain('The gods accept your offering.');

        const heard = await home.hears(async () => {
            await home.use(Burner.cold, 'Light');
            await home.until(async () => (await home.see(Burner.lit)).length === 1);
        });
        // fire_crackling_med
        expect(heard).toEqual([{ id: 2066, delay: 0 }]);
        await home.use(Burner.cold, 'Light');
        await home.until(async () => (await home.see(Burner.lit)).length === 2);
        expect(home.held('rs:marrentill')).toBe(0);
        const lit = prayer();
        const left = home.held(BONES);
        await home.useOn(BONES, Altar.guthix, 2);
        await home.until(() => home.held(BONES) < left);
        await home.standIn(CHAPEL, { x: 3, y: 3 });
        const more = left - home.held(BONES);
        expect(more).toBeGreaterThanOrEqual(1);
        expect(prayer() - lit).toBeCloseTo(more * BIG_BONES_XP * 2.5);
        expect(await home.chat()).toContain('The gods are very pleased with your offering.');
    });

    it('has its burners go out after two minutes', async () => {
        await time.advance(200);
        expect(await home.see(Burner.lit)).toEqual([]);
        expect(await home.see(Burner.cold)).toHaveLength(2);
    });

    it("has its organ played, for its own happy piece and not the churches'", async () => {
        const ORGAN = 13216;
        house().rooms[1].pieces.musical = 'organ';
        await home.goHome();
        await home.standIn(CHAPEL, { x: 3, y: 3 });
        const heard = jest.spyOn(home.self.music, 'jingle');
        const played = jest.spyOn(home.self, 'playAnimation');
        await home.use(ORGAN, 'Play');
        await home.until(() => heard.mock.calls.length > 0);
        expect([heard.mock.calls, heard.mock.results[0].value]).toEqual([[['rs:jingle_72']], true]);
        expect(played).toHaveBeenCalledWith(3675);
        played.mockRestore();
        heard.mockRestore();
    });
});
