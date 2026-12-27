import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { freeTileAround } from '@plugins/combat/core/squares';
import { breweryAt } from '@plugins/skills/brewing/brewery';
import { farmOf, showsAll, showsBin } from '@plugins/skills/farming/acts';
import { crops, patchOf } from '@plugins/skills/farming/farm';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { writesDown } from './util/listen';
import { oneByOne } from './util/one-by-one';
import { quester } from './util/quester';

/**
 * Every option of Farming and Brewing that their other scenes do not click, clicked with the mouse once: the shed's shelves, the bin's tomatoes, each
 * kind of fruit and what else is picked by hand, sacks, baskets, scarecrows, cans, "Guide", "Level", malt, a keg and cider.
 */
describe('Farming and Brewing, click by click', () => {
    const FARM = { x: 3056, y: 3311 };
    const BIN = { id: 7836, x: 3056, y: 3312 };
    const SHED = 125;
    const PACK = 126;
    const RANGE = 2728;
    const PLACES: [crop: string, patch: number, x: number, y: number][] = [
        ['guam', 8150, 3058, 3311],
        ['marigold', 7847, 3054, 3307],
        ['cactus', 7771, 3315, 3202],
        ['bittercap mushroom', 8337, 3451, 3472],
        ['belladonna', 7572, 3086, 3354],
        ['calquat', 7807, 2795, 3100],
        ...['banana', 'orange', 'curry', 'pineapple', 'papaya', 'palm'].map((fruit): [string, number, number, number] => [
            fruit,
            7965,
            2860,
            3433,
        ]),
        ...['cadavaberry', 'dwellberry', 'jangerberry', 'whiteberry', 'poison ivy'].map((berry): [string, number, number, number] => [
            berry,
            7578,
            2940,
            3221,
        ]),
    ];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;

    const until = async (done: () => boolean, ticks: number): Promise<void> => {
        await q.until(done, ticks);
        expect(done()).toBe(true);
    };
    /** An option of a cell in one of the shed's windows, by the cell's number. */
    const clicksCell = async (widget: number, container: number, cell: number, option: string): Promise<void> => {
        const [columns, across, down] = widget === SHED ? [3, 96, 64] : [2, 111, 48];
        const grid = Object.values((await player.interfaces()).widgets)
            .flat()
            .find(shown => shown?.id === (widget << 16) + container)!;
        await player.menuPick(grid.x + (cell % columns) * across + 16, grid.y + Math.floor(cell / columns) * down + 16, option);
        await time.advance(2);
    };
    const itemRef = (key: string): string => `item:${q.me().inventory.findIndex(gameId(key))}`;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2240, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: FARM, skills: { farming: 99, cooking: 99, hitpoints: 99, woodcutting: 60 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        // By the calquat, and whoever is bitten fights back and picks no more
        scene.world.npcList.filter(npc => npc?.key === 'rs:jungle_spider').forEach(npc => npc?.despawn());
        await time.advance(2);
    }, 300_000);

    beforeEach(async () => {
        q.me().interfaceState.closeAllSlots();
        q.me().inventory.clear();
        await q.goTo(FARM);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes in and gives back whatever has a place in the shed, by each of its options', async () => {
        const { tries, judged } = oneByOne();
        const tools = ['rake', 'seed_dibber', 'spade', 'secateurs', 'watering_can', 'gardening_trowel'].map(tool => `rs:${tool}`);
        const stacks = ['rs:bucket', 'rs:compost', 'rs:super_compost'];
        q.give(Object.fromEntries([...tools.map(tool => [tool, 1]), ...stacks.map(stack => [stack, 7])]));
        await clickInView(player, time, `npc:${q.near('rs:tool_leprechaun').worldIndex}`, 'Exchange');
        await until(() => q.me().interfaceState.widgetOpen('screen', SHED), 25);
        await time.advance(1);
        for (const [cell, tool] of tools.entries()) {
            await tries(`${tool} stored`, async () => {
                await clicksCell(PACK, 0, cell, 'Store');
                expect(q.held(tool)).toBe(0);
            });
        }
        for (const [cell, stack] of stacks.entries()) {
            await tries(`${stack} stored by one, five and any number`, async () => {
                await clicksCell(PACK, 1, cell, 'Store 1');
                expect(q.held(stack)).toBe(6);
                await clicksCell(PACK, 1, cell, 'Store X');
                await player.say('2');
                await time.advance(2);
                expect(q.held(stack)).toBe(4);
                await clicksCell(PACK, 1, cell, 'Store 5');
                expect(q.held(stack)).toBe(0);
            });
        }
        for (const [cell, tool] of tools.entries()) {
            await tries(`${tool} taken back`, async () => {
                await clicksCell(SHED, 67, cell, 'Remove');
                expect(q.held(tool)).toBe(1);
            });
        }
        for (const [cell, stack] of stacks.entries()) {
            await tries(`${stack} taken back by one, any number and all`, async () => {
                await clicksCell(SHED, 68, cell, 'Remove 1');
                expect(q.held(stack)).toBe(1);
                await clicksCell(SHED, 68, cell, 'Remove X');
                await player.say('2');
                await time.advance(2);
                expect(q.held(stack)).toBe(3);
                await clicksCell(SHED, 68, cell, 'Remove All');
                expect(q.held(stack)).toBe(7);
            });
        }
        judged();
    }, 400_000);

    it('gives rotten tomatoes out of the bin, and advice for what goes into it', async () => {
        const bin = `rs:object/${BIN.id}`;
        farmOf(q.me()).bins = { [bin]: { contents: 'tomatoes', amount: 2, isOpened: true } };
        showsBin(q.me(), bin);
        await time.advance(2);
        await q.clicks(BIN.id, BIN, 'Take-tomato');
        await until(() => q.held('rs:rotten_tomato') === 1, 12);
        q.give({ 'rs:weeds': 1 });
        await q.uses('rs:weeds', `npc:${q.near('rs:elstan').worldIndex}`);
        await until(() => q.me().interfaceState.widgetOpen('chatbox'), 20);
        expect(q.held('rs:weeds')).toBe(1);
    }, 240_000);

    it('has everything that is picked by hand picked, wherever it grows', async () => {
        const { tries, judged } = oneByOne();
        for (const [name, id, x, y] of PLACES) {
            await tries(name, async () => {
                const object = `rs:object/${id}`;
                const crop = crops.get(name)!;
                farmOf(q.me()).patches[object] = {
                    weeds: 0,
                    stage: crop.stages,
                    crop: name,
                    checked: true,
                    fruit: crop.bears?.holds,
                    lives: 3,
                };
                q.me().inventory.clear();
                q.give({ 'rs:spade': 1 });
                q.me().equipment.set(9, { itemId: gameId('rs:leather_gloves'), amount: 1 });
                // The largest patch is three tiles wide
                const beside = freeTileAround(q.me(), new Position(x + 1, y + 1, 0), 1, 2, 'any')!;
                await q.goTo(beside);
                showsAll(q.me());
                await time.advance(2);
                const patch = (await player.look(8)).entities.find(({ ref }) => ref === `object:${id}@${x},${y}`)!;
                const picks = patch.options.find(option => /^(Pick|Harvest)/.test(option))!;
                expect(picks).toBeDefined();
                await clickInView(player, time, patch.ref, picks);
                await q.until(() => q.held(crop.produce!) > 0, 30);
                expect(`${picks}: ${q.held(crop.produce!) > 0}`).toBe(`${picks}: true`);
            });
        }
        judged();
    }, 900_000);

    it('opens the guide from a patch', async () => {
        await q.clicks(8550, { x: 3050, y: 3307 }, 'Guide');
        await until(() => q.me().interfaceState.hasModalOpen(), 6);
    }, 120_000);

    it('fills a basket and a sack by what is used on them, and empties them again', async () => {
        const { tries, judged } = oneByOne();
        for (const [empty, thing, full, holds] of [
            ['rs:basket', 'rs:tomato', 'rs:tomatoes', 5],
            ['rs:empty_sack', 'rs:cabbage', 'rs:cabbages', 10],
        ] as const) {
            await tries(`${thing} on ${empty}`, async () => {
                q.me().inventory.clear();
                q.give({ [empty]: 1, [thing]: holds });
                await time.advance(1);
                await q.uses(thing, itemRef(empty));
                await until(() => q.held(`${full}_${holds}`) === 1, 5);
                await q.clicksItem(`${full}_${holds}`, 'Remove-one');
                await until(() => q.held(`${full}_${holds - 1}`) === 1, 5);
                await q.clicksItem(`${full}_${holds - 1}`, 'Fill');
                await until(() => q.held(`${full}_${holds}`) === 1, 5);
            });
        }
        judged();
    }, 240_000);

    it.each([
        ['yew', 'a yew tree seed', 'yew seed'],
        ['magic', 'a Magic Tree seed', 'magic tree seed'],
        ['spirit', 'a Spirit Tree seed', 'spirit tree seed'],
    ])('sows and waters the seed of a %s tree in a pot, as recorded', async (tree, sown, watered) => {
        q.give({ [`rs:${tree}_seed`]: 1, 'rs:plant_pot:5354': 1, 'rs:gardening_trowel': 1, 'rs:watering_can': 1, 'rs:watering_can_1': 1 });
        await q.uses(`rs:${tree}_seed`, itemRef('rs:plant_pot:5354'));
        expect(await q.told(2)).toContain(`You sow ${sown} in the plantpot.`);
        const seedling = `rs:${tree}_seedling`;
        await q.uses('rs:watering_can', itemRef(seedling));
        expect(await q.told(2)).toEqual(['You need to fill the watering can first.']);
        await q.uses('rs:watering_can_1', itemRef(seedling));
        expect(await q.told(2)).toEqual([`You water the ${watered}.`]);
    });

    it('makes a scarecrow, from the sack to the flower patch, and fills a can', async () => {
        const { x, y } = { x: 3014, y: 3296 };
        q.give({ 'rs:empty_sack': 1, 'rs:bronze_spear': 1, 'rs:watermelon': 1 });
        // On the bale's side of the fence: from the tiles beyond it there is no way to the bale
        await q.goTo({ x, y: y - 2 });
        await q.uses('rs:empty_sack', `object:8713@${x},${y}`);
        const written = await writesDown(time, 8);
        expect(written.map(([, what]) => what)).toEqual(expect.arrayContaining(['moves 832', '2584:10']));
        expect(q.held('rs:hay_sack')).toBe(1);
        expect((await player.look(0)).chat.map(({ text }) => text)).toContain('You fill the sack with straw.');
        await q.uses('rs:bronze_spear', itemRef('rs:hay_sack'));
        await until(() => q.held('rs:hay_sack:6058') === 1, 5);
        await q.uses('rs:watermelon', itemRef('rs:hay_sack:6058'));
        await until(() => q.held('rs:scarecrow') === 1, 5);
        farmOf(q.me()).patches['rs:object/7847'] = { weeds: 0, stage: 0 };
        await q.goTo({ x: 3056, y: 3306 });
        showsAll(q.me());
        await time.advance(2);
        await q.uses('rs:scarecrow', 'object:7847@3054,3307');
        await until(() => patchOf(farmOf(q.me()), 'rs:object/7847').scarecrow === true, 20);

        q.me().inventory.clear();
        q.give({ 'rs:watering_can': 1 });
        await q.goTo({ x: 3221, y: 3224 });
        await q.uses('rs:watering_can', 'object:879@3221,3226');
        await until(() => q.held('rs:watering_can_8') === 1, 15);
    }, 300_000);

    it('makes malt on a range, a keg with a knife, and cider; and tells how much is left', async () => {
        const vat = 'rs:object/7494';
        await q.goTo({ x: 2916, y: 10193, level: 1 });
        const range = { objectId: RANGE, x: 2915, y: 10192, level: 1, type: 10, orientation: 0 } as LandscapeObject;
        q.me().instance.spawnGameObject(range);
        q.give({ 'rs:barley': 1, 'rs:knife': 1, 'rs:calquat_fruit': 1, 'rs:apple_mush': 4, 'rs:ale_yeast': 1 });
        await time.advance(2);
        await q.uses('rs:barley', `object:${RANGE}@${range.x},${range.y}`);
        await until(() => q.held('rs:barley_malt') === 1, 15);
        q.me().instance.despawnGameObject(range);
        await q.uses('rs:knife', itemRef('rs:calquat_fruit'));
        await until(() => q.held('rs:calquat_keg') === 1, 8);

        await q.uses('rs:apple_mush', 'object:7494@2917,10194');
        await until(() => breweryAt(farmOf(q.me()), vat).vat?.step === 'hops', 15);
        await q.uses('rs:ale_yeast', 'object:7494@2917,10194');
        await until(() => breweryAt(farmOf(q.me()), vat).vat?.step === 'brewing', 15);
        expect(q.held('rs:bucket')).toBe(4);
        breweryAt(farmOf(q.me()), vat).vat = { step: 'done', brew: 9 };
        await clickInView(player, time, 'object:7442@2918,10193', 'Turn');
        await until(() => breweryAt(farmOf(q.me()), vat).barrel?.holds === 'ale', 15);
        await time.advance(2);
        await clickInView(player, time, 'object:7431@2917,10193', 'Level');
        expect(await q.told(8)).toContain('There are 8 pints of cider left in the barrel.');
    }, 300_000);
});
