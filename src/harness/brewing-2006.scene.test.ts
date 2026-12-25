import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { type Vat, breweryAt, brews } from '@plugins/skills/brewing/brewery';
import { farmOf, timePassesElsewhere } from '@plugins/skills/farming/acts';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { quester } from './util/quester';

/**
 * Brewing by Jagex's manual (1850 and 1869, 2 November 2006): the rows of research/SHOULD-BE-SO-2006.md, list 14, that brewing.scene leaves
 * open. Their numbers are the list's.
 */
describe('brewing as it was', () => {
    const BREWERY = { x: 2916, y: 10193, level: 1 };
    const VAT = { object: 'rs:object/7494', ref: 'object:7494@2917,10194' };
    const BARREL = 'object:7431@2917,10193';
    const VALVE = 'object:7442@2918,10193';
    const APPLE_BARREL = 'object:7403@2914,10192';
    /** By Hetty's, in Rimmington. */
    const RANGE = { at: { x: 2969, y: 3210 }, ref: 'object:9682@2970,3209' };
    const BY_METARIALUS = { x: 3680, y: 9959 };
    const TREADS = 2306;
    const CIDER = brews.findIndex(({ called }) => called === 'cider');

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;

    const brewery = () => breweryAt(farmOf(q.me()), VAT.object);
    /** The brewery as it would be after all that led to it, shown to the player, who has these things. */
    const comes = async (vat: Vat | undefined, items: Record<string, number>): Promise<void> => {
        farmOf(q.me()).breweries = { [VAT.object]: { vat } };
        timePassesElsewhere(q.me(), true);
        q.me().inventory.clear();
        q.give(items);
        await q.goTo(BREWERY);
    };
    const until = async (done: () => boolean, ticks = 20): Promise<Observation[]> => {
        const seen = await q.until(done, ticks);
        expect(done()).toBe(true);
        return seen;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1850, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: RANGE.at, skills: { cooking: 70, hitpoints: 50, mining: 50, smithing: 50 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('2: barley on a range is malt', async () => {
        q.give({ 'rs:barley': 1 });
        await q.uses('rs:barley', RANGE.ref);
        await until(() => q.held('rs:barley_malt') === 1);
        expect(q.held('rs:barley')).toBe(0);
    }, 180_000);

    it('3: Metarialus of Port Phasmatys fills a pot with yeast for five ecto-tokens', async () => {
        q.me().inventory.clear();
        q.me().equipment.set(equipmentIndex('neck'), { itemId: gameId('rs:ghostspeak_amulet'), amount: 1 });
        q.give({ 'rs:pot': 1, 'rs:ecto_token': 7 });
        await q.goTo(BY_METARIALUS);
        await q.talksTo('rs:metarialus', [
            'Do you have any spare ale yeast?',
            "That's a good deal - please fill my pot with ale yeast for 5 ectotokens.",
            "That's all I need to know, thanks.",
        ]);
        expect([q.held('rs:ale_yeast'), q.held('rs:pot'), q.held('rs:ecto_token')]).toEqual([1, 0, 2]);
    }, 300_000);

    it.each([
        ['dwarven stout', 'rs:hammerstone_hops', 4, 'rs:dwarven_stout'],
        ['Asgarnian ale', 'rs:asgarnian_hops', 4, 'rs:asgarnian_ale'],
        ["wizard's mind bomb", 'rs:yanillian_hops', 4, 'rs:wizards_mind_bomb'],
        ['dragon bitter', 'rs:krandorian_hops', 4, 'rs:dragon_bitter'],
        ["slayer's respite", 'rs:wildblood_hops', 4, 'rs:slayers_respite'],
        ["Greenman's ale", 'rs:harralander', 4, 'rs:greenman_s_ale'],
        ['moonlight mead', 'rs:mushroom', 4, 'rs:moonlight_mead'],
        ["chef's delight", 'rs:chocolate_dust', 4, 'rs:chefs_delight'],
        ["axeman's folly", 'rs:oak_roots', 1, 'rs:axemans_folly'],
    ])(
        '5 to 7: %s is of %s',
        async (_ale, ingredient, amount, pint) => {
            await comes({ step: 'malt' }, { [ingredient]: amount, 'rs:beer_glass': 1 });
            await q.uses(ingredient, VAT.ref);
            await until(() => brewery().vat?.step === 'hops');
            expect(q.held(ingredient)).toBe(0);
            // Fermented, and good
            brewery().vat = { step: 'done', brew: brewery().vat!.brew };
            timePassesElsewhere(q.me(), true);
            await clickInView(player, time, VALVE, 'Turn');
            await until(() => brewery().barrel?.holds === 'ale');
            await time.advance(2);
            await q.uses('rs:beer_glass', BARREL);
            await until(() => q.held(pint) === 1);
        },
        300_000,
    );

    it('8 and 9: apples are trodden to mush, and four buckets of it with yeast are cider, without water or malt', async () => {
        await comes(undefined, { 'rs:cooking_apple': 4, 'rs:bucket': 1 });
        await q.uses('rs:cooking_apple', APPLE_BARREL);
        const treading = await until(() => q.held('rs:apple_mush') === 1, 25);
        expect(treading.some(({ type, id }) => type === 'self.animation' && id === TREADS)).toBe(true);

        q.give({ 'rs:apple_mush': 3, 'rs:ale_yeast': 1, 'rs:bucket_of_water': 2, 'rs:barley_malt': 2 });
        await q.uses('rs:apple_mush', VAT.ref);
        await until(() => brewery().vat?.step === 'hops');
        expect([q.held('rs:apple_mush'), q.held('rs:bucket'), brewery().vat?.brew]).toEqual([0, 4, CIDER]);
        for (const key of ['rs:bucket_of_water', 'rs:barley_malt']) {
            await q.uses(key, VAT.ref);
            await time.advance(6);
            expect(q.held(key)).toBe(2);
        }
        await q.uses('rs:ale_yeast', VAT.ref);
        await until(() => brewery().vat?.step === 'brewing');
    }, 600_000);

    it('13: a calquat fruit and a knife are a keg, which holds four glasses', async () => {
        await comes({ step: 'done', brew: 1 }, { 'rs:calquat_fruit': 1, 'rs:knife': 1 });
        await q.uses('rs:knife', `item:${q.me().inventory.findIndex(gameId('rs:calquat_fruit'))}`);
        await until(() => q.held('rs:calquat_keg') === 1);
        await clickInView(player, time, VALVE, 'Turn');
        await until(() => brewery().barrel?.holds === 'ale');
        await time.advance(2);
        await q.uses('rs:calquat_keg', BARREL);
        await until(() => q.held('rs:asgarnian_ale_4') === 1);
        for (const left of ['rs:asgarnian_ale_3', 'rs:asgarnian_ale_2', 'rs:asgarnian_ale_1', 'rs:calquat_keg']) {
            const [keg] = ['rs:asgarnian_ale_4', 'rs:asgarnian_ale_3', 'rs:asgarnian_ale_2', 'rs:asgarnian_ale_1'].filter(q.held);
            await q.clicksItem(keg, 'Drink');
            await until(() => q.held(left) === 1);
            await time.advance(3);
        }
    }, 600_000);

    it('14: a brew gone bad is of no use, and is drained away', async () => {
        await comes({ step: 'bad', brew: 1 }, { 'rs:beer_glass': 1 });
        await clickInView(player, time, VALVE, 'Turn');
        await until(() => brewery().barrel?.holds === 'bad');
        await time.advance(2);
        await q.uses('rs:beer_glass', BARREL);
        await time.advance(6);
        expect(q.held('rs:beer_glass')).toBe(1);
        await clickInView(player, time, BARREL, 'Drain');
        await until(() => brewery().barrel === undefined);
    }, 300_000);

    it("15: 'the stuff' does not go into cider, and a mature stout gives two levels where a stout gives one", async () => {
        await comes({ step: 'hops', brew: CIDER }, { 'rs:the_stuff': 1 });
        await q.uses('rs:the_stuff', VAT.ref);
        await time.advance(6);
        expect(q.held('rs:the_stuff')).toBe(1);

        const levels = (): number[] => [q.me().skills.getLevel('mining'), q.me().skills.getLevel('smithing')];
        for (const [stout, more] of [
            ['rs:dwarven_stout', 1],
            ['rs:dwarven_stout_m', 2],
        ] as const) {
            q.me().inventory.clear();
            q.me().skills.mining.level = 50;
            q.me().skills.smithing.level = 50;
            q.give({ [stout]: 1 });
            await q.clicksItem(stout, 'Drink');
            await until(() => q.held('rs:beer_glass') === 1);
            await time.advance(3);
            expect([stout, levels()]).toEqual([stout, [50 + more, 50 + more]]);
        }
    }, 300_000);
});
