import { gameId } from '@engine/config/item-keys';
import { AXE_OVERLAY } from '@plugins/minigames/duel-arena/screens';
import { CUPBOARDS, THINGS } from '@plugins/minigames/mage-training-arena/playground';
import { pointsOf } from '@plugins/minigames/mage-training-arena/points';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/** The Mage Training Arena's Alchemists' Playground: Jagex's manual, article 2334 (9 December 2006), and an OSRS recording (1757). */
describe("the Alchemists' Playground", () => {
    /** The arena's own, which cannot be traded; and those the bank pays in. */
    const COINS = 'rs:coins:8890';
    const REAL_COINS = 'rs:coins';
    const MAGIC_TAB = 6;
    const HIGH_ALCHEMY = (192 << 16) | 26;
    const PANEL = 194;
    const PORTAL = { x: 3363, y: 3321 };
    /** The cupboards' tiles, clockwise from the south-west. */
    const PLACES = [
        [3360, 9632],
        [3360, 9636],
        [3360, 9640],
        [3360, 9644],
        [3369, 9644],
        [3369, 9640],
        [3369, 9636],
        [3369, 9632],
    ].map(([x, y]) => ({ x, y }));
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const at = (): [number, number, number] => {
        const { x, y, level } = q.me().position;
        return [x, y, level];
    };
    const exp = (): number => q.me().skills.get('magic').exp;
    const overlay = async (): Promise<number> => (await player.interfaces()).interfaces.walkable ?? -1;
    /** The number of an object of the cupboards as it stands there now, shut or open. */
    const standing = async (index: number): Promise<number> => {
        const { x, y } = PLACES[index];
        const ids = [CUPBOARDS[index], CUPBOARDS[index] + 1];
        const { entities } = await player.look(4);
        return entities.find(({ type, id, at: there }) => type === 'object' && ids.includes(id!) && there.x === x && there.y === y)!.id!;
    };
    const searches = async (index: number): Promise<string[]> => {
        const { x, y } = PLACES[index];
        await q.goTo({ x: x === 3360 ? x + 1 : x - 1, y, level: 2 });
        await q.clicks(await standing(index), PLACES[index], 'Search');
        return q.told(3);
    };
    /** The price the client shows for a thing, and whether an arrow points to it. */
    const priced = async (key: string): Promise<{ price: number; free: boolean }> => {
        const { price, arrow } = THINGS.find(({ item }) => item === key)!;
        const shown = (await player.interfaces()).widgets.walkable ?? [];
        const child = (id: number) => shown.find(({ ref }) => ref === `widget:${(PANEL << 16) | id}`);
        // The arrow lies in a layer of its own
        const layer = shown.filter(({ parent }) => parent === ((PANEL << 16) | arrow) || parent === arrow);
        return { price: Number(child(price)!.text), free: layer.some(({ visible }) => visible) };
    };
    const casts = async (key: string): Promise<string[]> => {
        await player.openTab(MAGIC_TAB);
        await time.advance(1);
        await player.click(`widget:${HIGH_ALCHEMY}`);
        await time.advance(1);
        const ref = `item:${q.me().inventory.findIndex(gameId(key))}`;
        const { menu } = await player.menuFor(ref);
        await player.click(ref, menu.find(({ option }) => option.startsWith('Cast'))!.option);
        return q.told(6);
    };
    const enters = async (): Promise<string[]> => {
        await q.goTo({ x: 3363, y: 3318 });
        await q.clicks(10780, PORTAL, 'Enter');
        return q.told(6);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1504, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3363, y: 3318 }, skills: { magic: 55 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        q.give({ 'rs:progress_hat': 1, 'rs:nature_rune': 100, 'rs:fire_rune': 500, 'rs:bronze_dagger': 1 });
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lets nobody in with coins', async () => {
        q.give({ [REAL_COINS]: 10 });
        expect(await enters()).toEqual(["You can't take coins into the Alchemists' Playground."]);
        q.me().removeFirstItem(REAL_COINS);
        expect(await enters()).toContain("You've entered the Alchemists' Playground.");
        expect(at()).toEqual([3363, 9623, 2]);
        expect(await overlay()).toBe(PANEL);
    }, 180_000);

    it('has its five things side by side in the cupboards, clockwise, which open as they are searched', async () => {
        const called = jest.spyOn(q.near('rs:alchemy_guardian'), 'say');
        const changes = (): number => called.mock.calls.length;
        // The things go a cupboard on with each change, and so does the search: what lay where as it began
        const found: (string | null)[] = [];
        let opened = 0;
        while (found.length < CUPBOARDS.length) {
            const before = changes();
            const index = (found.length + before) % CUPBOARDS.length;
            const said = await searches(index);
            const isOpen = (await standing(index)) === CUPBOARDS[index] + 1;
            if (changes() !== before) {
                // They changed places under the search: once more
                continue;
            }
            expect(isOpen).toBe(true);
            opened = index;
            const thing = said.find(line => line.startsWith('You found: '));
            found.push(thing?.replace('You found: ', '') ?? null);
            if (!thing) {
                expect(said).toContain('The cupboard is empty.');
            }
        }
        const from = found.indexOf('Leather boots');
        const inOrder = found.map((_, index) => found[(from + index) % found.length]);
        expect(inOrder).toEqual(['Leather boots', 'Adamant kiteshield', 'Adamant med helm', 'Emerald', 'Rune longsword', null, null, null]);
        // And they shut as the things change places
        const before = changes();
        await q.until(() => changes() > before, 55);
        await time.advance(1);
        expect(await standing(opened)).toBe(CUPBOARDS[opened]);
        called.mockRestore();
    }, 600_000);

    it('has either alchemy make as many coins as the list says, for no runes where the arrow points', async () => {
        q.me().inventory.clear();
        q.give({ 'rs:progress_hat': 1, 'rs:nature_rune': 100, 'rs:fire_rune': 500, 'rs:bronze_dagger': 1 });
        THINGS.forEach(({ item }) => q.give({ [item]: 1 }));
        for (const { item } of THINGS) {
            const { price, free } = await priced(item);
            const before = { coins: q.held(COINS), natures: q.held('rs:nature_rune'), exp: exp() };
            const guardian = q.near('rs:alchemy_guardian');
            const called = jest.spyOn(guardian, 'say');
            const heard = jest.spyOn(q.me().outgoingPackets, 'playSound');
            await casts(item);
            // Seven cycles into the cast, here as anywhere (57 of the recorded castings are in this room, OSRS 1757)
            expect(heard.mock.calls).toContainEqual([97, 1, 7]);
            heard.mockRestore();
            if (called.mock.calls.length === 0) {
                expect(q.held(COINS) - before.coins).toBe(price);
                expect(before.natures - q.held('rs:nature_rune')).toBe(free ? 0 : 1);
            }
            called.mockRestore();
            expect(exp() - before.exp).toBe(65);
            expect(q.held(item)).toBe(0);
        }
    }, 300_000);

    it('converts nothing one has brought, and lets nobody wear what lies there', async () => {
        await casts('rs:bronze_dagger');
        expect(q.held('rs:bronze_dagger')).toBe(1);
        q.give({ 'rs:leather_boots:6893': 1 });
        await q.clicksItem('rs:leather_boots:6893', 'Wear');
        expect(await q.told(3)).toEqual(["You can't wear the items found in this room."]);
        expect(q.held('rs:leather_boots:6893')).toBe(1);
    }, 120_000);

    it('pays for coins in the collector at once, and a tenth of them into the bank as one leaves', async () => {
        const inBank = (): number => q.me().bank.amount(gameId(REAL_COINS));
        q.give({ [COINS]: 572 - q.held(COINS) });
        const before = { exp: exp(), bank: inBank(), points: pointsOf(q.me()).alchemist };
        await q.goTo({ x: 3364, y: 9649, level: 2 });
        await q.clicks(10734, { x: 3364, y: 9650 }, 'Deposit');
        await q.until(() => q.me().interfaceState.widgetOpen('chatbox'), 6);
        expect(await talkThrough(player, time)).toContain(
            "You've just deposited 572 coins, earning you 5 Alchemist Pizazz Points and 1,144 magic XP. So far you're taking 57 coins as a reward when you leave!",
        );
        expect(q.held(COINS)).toBe(0);
        expect(exp() - before.exp).toBe(1_144);
        expect(pointsOf(q.me()).alchemist - before.points).toBe(5);
        // With more in hand one is warned, and may stay; coins of one's own, won in there, are not the room's
        q.give({ [COINS]: 40, [REAL_COINS]: 25 });
        await q.goTo({ x: 3363, y: 9624, level: 2 });
        await q.clicks(10782, { x: 3362, y: 9623 }, 'Enter');
        await time.advance(4);
        expect(await talkThrough(player, time, ['No.'])).toContain('You still have coins in your inventory, do you still want to leave?');
        expect(at()[2]).toBe(2);
        await q.clicks(10782, { x: 3362, y: 9623 }, 'Enter');
        await time.advance(4);
        await talkThrough(player, time, ['Yes.']);
        await time.advance(2);
        expect(at()).toEqual([3363, 3320, 0]);
        expect([q.held(COINS), q.held(REAL_COINS)]).toEqual([0, 25]);
        expect(inBank() - before.bank).toBe(57);
        expect(await overlay()).toBe(AXE_OVERLAY);
    }, 300_000);
});
