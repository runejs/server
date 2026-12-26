import { gameId } from '@engine/config/item-keys';
import { type Kind, earn, keptOf, pointsOf } from '@plugins/minigames/mage-training-arena/points';
import { REWARDS } from '@plugins/minigames/mage-training-arena/shop';
import type { PlayerChannel, WidgetView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { fillPack } from './util/full-pack';
import { quester } from './util/quester';
import { clickInStock } from './util/stock';

/** The Mage Training Arena's Rewards Guardian: the prices of Jagex's manual, article 2334 (9 December 2006). */
describe("the Rewards Guardian's shop", () => {
    const GUARDIAN = 'rs:rewards_guardian';
    const SHOP = 197;
    /** From one thing to the next in its window, which lays them farther apart than other shops do. */
    const PITCH = { x: 68, y: 52 };
    const KINDS: Kind[] = ['telekinetic', 'alchemist', 'enchantment', 'graveyard'];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const points = (): number[] => KINDS.map(kind => pointsOf(q.me())[kind]);
    const isOpen = (): boolean => q.me().interfaceState.widgetOpen('screen', SHOP);
    const give = (telekinetic: number, alchemist: number, enchantment: number, graveyard: number): void =>
        [telekinetic, alchemist, enchantment, graveyard].forEach((amount, index) => earn(q.me(), KINDS[index], amount));
    /** What the client shows in the open shop. */
    const stock = async (): Promise<WidgetView> => ((await player.interfaces()).widgets.screen ?? []).find(({ items }) => items?.length)!;
    /** Clicks an option on a reward in the open shop. */
    const asks = async (item: string, option: 'Value' | 'Buy'): Promise<string[]> => {
        const shown = await stock();
        expect(await clickInStock(player, shown, shown.items!.find(({ id }) => id === gameId(item))!, option, PITCH)).toBe(true);
        return q.told(3);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 197, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3363, y: 3307, level: 1 }, skills: { magic: 59 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is shut to who has not spoken to the guardian downstairs', async () => {
        expect(await q.talksTo(GUARDIAN, [], 'Trade-with')).toContain('Well, you need to talk to him first.');
        expect(isOpen()).toBe(false);
        keptOf(q.me()).known = true;
    }, 180_000);

    it("shows its things and one's points, and says what a thing costs", async () => {
        give(500, 500, 5_000, 500);
        await q.talksTo(GUARDIAN, ['Can I trade my Pizazz Points please?']);
        await q.until(isOpen, 20);
        await time.advance(1);
        const shown = (await player.interfaces()).widgets.screen ?? [];
        const text = shown.map(({ text: line }) => line ?? '');
        expect(text).toEqual(expect.arrayContaining(['500', '5,000']));
        expect((await stock()).items!.map(({ id }) => id)).toEqual(REWARDS.map(({ item }) => gameId(item)));
        expect(await asks('rs:infinity_boots', 'Value')).toEqual([
            'Infinity boots: currently costs 120 Telekinetic, 120 Alchemist, 1,200 Enchantment and 120 Graveyard Pizazz Points.',
        ]);
    }, 180_000);

    it('sells for points, once each, and not without them', async () => {
        expect(await asks('rs:infinity_boots', 'Buy')).toEqual(['You have purchased: Infinity boots x 1']);
        expect([q.held('rs:infinity_boots'), ...points()]).toEqual([1, 380, 380, 3_800, 380]);
        expect(await asks('rs:infinity_top', 'Buy')).toEqual(["You don't have enough Pizazz Points to buy that."]);
        expect([q.held('rs:infinity_top'), ...points()]).toEqual([0, 380, 380, 3_800, 380]);
        // Nor for one with no room, who keeps the points
        fillPack(q.me());
        expect(await asks('rs:law_rune', 'Buy')).toEqual(["You don't have enough inventory space."]);
        expect(points()).toEqual([380, 380, 3_800, 380]);
        q.me().inventory.clear();
    }, 120_000);

    it('gives each wand but the first for the one before it', async () => {
        expect(await asks('rs:apprentice_wand', 'Buy')).toEqual(['You need a Beginner wand to upgrade.']);
        await asks('rs:beginner_wand', 'Buy');
        expect(await asks('rs:apprentice_wand', 'Buy')).toEqual(['You have purchased: Apprentice wand x 1']);
        expect([q.held('rs:beginner_wand'), q.held('rs:apprentice_wand'), ...points()]).toEqual([0, 1, 290, 290, 2_900, 290]);
    }, 120_000);

    it('teaches Bones to Peaches at level 60, once', async () => {
        give(0, 100, 0, 0);
        expect(await asks('rs:bones_to_peaches', 'Buy')).toEqual(['You need a Magic level of 60 to learn that spell.']);
        const { skills } = q.me();
        skills.setExp('magic', skills.getExpForLevel(60));
        skills.setLevel('magic', 60);
        expect(await asks('rs:bones_to_peaches', 'Buy')).toEqual(['You have purchased: Bones to peaches x 1']);
        expect(q.me().savedMetadata.mta_bones_to_peaches).toBe(true);
        expect([q.held('rs:bones_to_peaches'), ...points()]).toEqual([0, 90, 90, 900, 90]);
        expect(await asks('rs:bones_to_peaches', 'Buy')).toEqual(['You already know that spell.']);
        expect(points()).toEqual([90, 90, 900, 90]);
    }, 120_000);
});
