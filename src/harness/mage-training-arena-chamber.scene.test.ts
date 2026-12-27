import { gameId } from '@engine/config/item-keys';
import { AXE_OVERLAY } from '@plugins/minigames/duel-arena/screens';
import { LEVELS, SHAPES } from '@plugins/minigames/mage-training-arena/chamber';
import { earn, pointsOf } from '@plugins/minigames/mage-training-arena/points';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/** The Mage Training Arena's Enchanting Chamber: Jagex's manual, article 2334 (9 December 2006), and an OSRS recording (1757). */
describe('the Enchanting Chamber', () => {
    const ORB = 'rs:orb:6902';
    const RUNES = ['rs:cosmic_rune', 'rs:blood_rune', 'rs:death_rune'];
    const MAGIC_TAB = 6;
    const ENCHANT_LEVEL_1 = (192 << 16) | 3;
    const ENCHANTS = 931;
    const PANEL = 195;
    const [CUBE, CYLINDER, PENTAMID, ICOSAHEDRON] = SHAPES;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const at = (): [number, number, number] => {
        const { x, y, level } = q.me().position;
        return [x, y, level];
    };
    const points = (): number => pointsOf(q.me()).enchantment;
    const exp = (): number => q.me().skills.get('magic').exp;
    /** Casts the first enchantment on something in the pack. */
    const enchants = async (key: string, ticks = 4): Promise<string[]> => {
        await player.openTab(MAGIC_TAB);
        await time.advance(1);
        await player.click(`widget:${ENCHANT_LEVEL_1}`);
        await time.advance(1);
        const ref = `item:${q.me().inventory.findIndex(gameId(key))}`;
        const { menu } = await player.menuFor(ref);
        await player.click(ref, menu.find(({ option }) => option.startsWith('Cast'))!.option);
        return q.told(ticks);
    };
    /** The picture the client shows beside "Bonus:", as the shape it is of. */
    const pictured = async (): Promise<string[]> => {
        expect(await overlay()).toBe(PANEL);
        const shown = (await player.interfaces()).widgets.walkable ?? [];
        // Each lies in a layer of its own, which is shown or hidden
        const isShown = (picture: number): boolean =>
            shown.some(({ ref, visible }) => ref === `widget:${(PANEL << 16) | (picture + 4)}` && visible);
        return SHAPES.filter(({ picture }) => isShown(picture)).map(({ name }) => name);
    };

    const overlay = async (): Promise<number> => (await player.interfaces()).interfaces.walkable ?? -1;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1503, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3361, y: 3318 }, skills: { magic: 7 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        q.give({ 'rs:progress_hat': 1, 'rs:water_rune': 100, 'rs:cosmic_rune': 100 });
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is entered by its portal', async () => {
        await q.clicks(10779, { x: 3360, y: 3318 }, 'Enter');
        expect(await q.told(4)).toContain("You've entered the Enchantment Chamber.");
        expect(at()).toEqual([3373, 9640, 0]);
        expect(await overlay()).toBe(PANEL);
    }, 120_000);

    it('gives a shape from each of its four piles, one to a click', async () => {
        for (const [shape, tile] of [
            [CUBE, { x: 3345, y: 9654 }],
            [CYLINDER, { x: 3379, y: 9655 }],
            [ICOSAHEDRON, { x: 3376, y: 9624 }],
            [PENTAMID, { x: 3347, y: 9628 }],
        ] as const) {
            await q.goTo({ x: tile.x, y: tile.y - 1 });
            await q.clicks(Number(shape.pile.split('/')[1]), tile, 'Take-from');
            await q.until(() => q.held(shape.item) > 0);
            await time.advance(2);
            expect(q.held(shape.item)).toBe(1);
        }
    }, 240_000);

    it('has a shape become an orb for a point, and one more for the shape in the corner of the screen', async () => {
        const [shown] = await pictured();
        for (const { item, name } of SHAPES) {
            const before = { points: points(), exp: exp() };
            const said = await enchants(item);
            const hadBonus = said.some(line => line === 'You get 1 bonus point!');
            expect(points() - before.points).toBe(hadBonus ? 2 : 1);
            expect(exp() - before.exp).toBe(LEVELS['rs:enchant_level1'].experience);
            if (name === shown && (await pictured())[0] === shown) {
                expect(hadBonus).toBe(true);
            }
        }
        expect(q.held(ORB)).toBe(4);
        expect(await enchants(ORB)).toContain('You cannot convert the orbs.');
        expect(q.held(ORB)).toBe(4);
    }, 240_000);

    it("pays for a dragonstone twice the spell's level, and the level more with every tenth shape, which it is none of", async () => {
        q.give({ 'rs:dragonstone:6903': 6, [CUBE.item]: 6 });
        const gains = async (key: string): Promise<number> => {
            const before = points();
            const said = await enchants(key);
            return points() - before - (said.includes('You get 1 bonus point!') ? 1 : 0);
        };
        const gained: number[] = [];
        for (const key of [...Array(6).fill('rs:dragonstone:6903'), ...Array(6).fill(CUBE.item)]) {
            gained.push(await gains(key));
        }
        // Four shapes were enchanted before: the sixth of these is the tenth
        expect(gained).toEqual([2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 2]);
    }, 400_000);

    it('casts no oftener than every three ticks', async () => {
        q.give({ [CUBE.item]: 1 });
        await enchants(CUBE.item, 0);
        let begun = false;
        for (let tick = 0; tick < 5 && !begun; tick++) {
            begun = (await time.advance(1)).observations.some(({ type, id }) => type === 'self.animation' && id === ENCHANTS);
        }
        expect([begun, q.held(CUBE.item)]).toEqual([true, 0]);
        expect(q.me().delayManager.isDelayed()).toBe(true);
        await time.advance(3);
        expect(q.me().delayManager.isDelayed()).toBe(false);
    }, 60_000);

    it('gives three runes of a kind for twenty orbs down the hole, one by one or all at once', async () => {
        await q.goTo({ x: 3365, y: 9640 });
        const runes = (): number => RUNES.reduce((sum, key) => sum + q.held(key), 0);
        const before = { runes: runes(), exp: exp() };
        expect(q.held(ORB)).toBe(17);
        await q.uses(ORB, 'object:10803@3363,9640');
        await time.advance(4);
        expect(q.held(ORB)).toBe(16);
        q.give({ [ORB]: 3 });
        await q.clicks(10803, { x: 3363, y: 9640 }, 'Deposit');
        await time.advance(4);
        expect(q.held(ORB)).toBe(0);
        expect(runes() - before.runes).toBe(3);
        // For the orbs themselves there is none
        expect(exp()).toBe(before.exp);
    }, 120_000);

    it('has its bonus change to another shape every forty ticks, which the guardian calls out', async () => {
        const [first] = await pictured();
        const guardian = q.near('rs:enchantment_guardian');
        const called = jest.spyOn(guardian, 'say');
        await q.until(() => called.mock.calls.length > 0, 45);
        await time.advance(1);
        const [second] = await pictured();
        expect(second).not.toBe(first);
        expect(called.mock.calls).toEqual([[`The bonus shape has changed to the ${second}.`]]);
        await time.advance(38);
        expect(called).toHaveBeenCalledTimes(1);
        await time.advance(1);
        expect(called).toHaveBeenCalledTimes(2);
        called.mockRestore();
    }, 120_000);

    it('shows no points any more to whoever destroys their hat in it', async () => {
        const onStrip = async (): Promise<string | undefined> =>
            (await player.interfaces()).widgets.walkable?.find(({ ref }) => ref === `widget:${(PANEL << 16) | 3}`)?.text;
        expect(await onStrip()).toBe(`${points()}`);
        expect(points()).toBeGreaterThan(0);
        await q.clicksItem('rs:progress_hat', 'Destroy');
        await time.advance(2);
        await player.click(`widget:${(94 << 16) | 4}`);
        await time.advance(2);
        expect([q.held('rs:progress_hat'), points(), await onStrip()]).toEqual([0, 0, '0']);
        earn(q.me(), 'enchantment', 5);
    }, 120_000);

    it('keeps its things when one leaves', async () => {
        q.give({ [ORB]: 1, [CUBE.item]: 1, 'rs:dragonstone:6903': 1 });
        await q.goTo({ x: 3373, y: 9640 });
        await q.clicks(10782, { x: 3374, y: 9640 }, 'Enter');
        await time.advance(5);
        expect(at()).toEqual([3361, 3318, 0]);
        expect([q.held(ORB), q.held(CUBE.item), q.held('rs:dragonstone:6903')]).toEqual([0, 0, 0]);
        expect(await overlay()).toBe(AXE_OVERLAY);
        expect(points()).toBeGreaterThan(0);
    }, 120_000);
});
