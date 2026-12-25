import { gameId } from '@engine/config/item-keys';
import type { OwnedHouse, OwnedRoom } from '@plugins/skills/construction/owned-house';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome, GARDEN } from './util/at-home';
import { clickInView } from './util/click-in-view';

/** Two rules nothing else plays: Teleport to House goes to one's own and nowhere without one, and no house has a 21st room. */
describe("a house's spell and its most rooms", () => {
    const HOUSE_SPELL = (192 << 16) | 581;
    const SPELLS = 6;
    const EXPERIENCE = 30;
    const DOORWAY = 15313;
    const RUNES = ['rs:air_rune', 'rs:earth_rune', 'rs:law_rune'];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let home: AtHome;

    const runes = (): number[] => RUNES.map(key => home.held(key));
    const magic = (): number => home.self.skills.magic.exp;
    const isIn = (): boolean => home.self.position.x > 6000;
    const cast = async (): Promise<void> => {
        await player.openTab(SPELLS);
        await time.advance(1);
        await player.click(`widget:${HOUSE_SPELL}`);
        await time.advance(8);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2578 });
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { magic: 40, construction: 60 },
            inventory: [...RUNES.map(key => ({ itemId: gameId(key), amount: 2 })), { itemId: gameId('rs:coins'), amount: 10_000 }],
        });
        ({ player, time } = await scene.begin());
        home = new AtHome(scene, player, time);
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('goes nowhere for one without a house, and costs them nothing', async () => {
        const before = magic();
        await cast();
        expect(await home.chat()).toContain('You must have a house to teleport to before attempting that.');
        expect([isIn(), runes(), magic()]).toEqual([false, [2, 2, 2], before]);
    });

    it('takes its owner home for a rune of each and 30 experience', async () => {
        await home.settle([]);
        home.self.arena!.close();
        await time.advance(3);
        expect(isIn()).toBe(false);
        const before = magic();
        await cast();
        await home.until(isIn, 10);
        expect([runes(), magic() - before]).toEqual([[1, 1, 1], EXPERIENCE]);
        const { x, y } = home.self.position;
        expect([x - GARDEN.x, y - GARDEN.y].every(tile => tile >= 0 && tile < 8)).toBe(true);
    });

    it('has a 20th room built on, and no 21st', async () => {
        // Nineteen with the garden, in rows of five north of it, so that the garden's west side is free
        const rooms = Array.from(
            { length: 18 },
            (_, i): Omit<OwnedRoom, 'level'> => ({ kind: 'parlour', x: -2 + (i % 5), y: 1 + Math.floor(i / 5), turn: 0, pieces: {} }),
        );
        await home.settle(rooms, true);
        const house = (): OwnedHouse => home.self.savedMetadata.house;
        expect(house().rooms).toHaveLength(19);
        const buildOn = async (side: number): Promise<void> => {
            const doorways = await home.see(DOORWAY);
            const doorway = doorways.find(({ at }) => at.x === GARDEN.x + side && at.y >= GARDEN.y && at.y < GARDEN.y + 8);
            await clickInView(player, time, doorway!.ref, 'Build');
            await time.advance(3);
        };
        await buildOn(0);
        expect(await home.screen()).toBe(402);
        await player.click(`widget:${(402 << 16) | 160}`);
        await home.choose('Build');
        await time.advance(4);
        expect(house().rooms).toHaveLength(20);
        const coins = home.held('rs:coins');
        await buildOn(7);
        expect(await home.chat()).toContain('You currently have the maximum amount of rooms available.');
        expect(await home.screen()).toBeNull();
        expect([house().rooms.length, home.held('rs:coins')]).toEqual([20, coins]);
    });
});
