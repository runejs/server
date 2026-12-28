import { gameId } from '@engine/config/item-keys';
import { farmOf, showsAll } from '@plugins/skills/farming/acts';
import { type Patch, crops, hasten, isKeptWell, patchOf } from '@plugins/skills/farming/farm';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { keepJournal } from './util/journal';
import { quester } from './util/quester';

/**
 * Farming by Jagex's manual (1875 to 1885, November 2006), tip.it's guide (October 2006) and a film of 26 January 2007 (t8KBBpVzOP4): the
 * rows of research/SHOULD-BE-SO-2006.md, list 13, that the other farming scenes leave open. Their numbers are the list's.
 */
describe('farming as it was', () => {
    // The farm south of Falador: its allotment, its herbs and its flowers
    const FARM = { x: 3056, y: 3307 };
    const ALLOTMENT = { object: 'rs:object/8551', ref: 'object:8551@3058,3307' };
    const HERBS = { object: 'rs:object/8150', ref: 'object:8150@3058,3311' };
    const FLOWERS = { object: 'rs:object/7847', ref: 'object:7847@3054,3307' };
    const FALADOR_PARK = { at: { x: 3003, y: 3375 }, object: 'rs:object/8389', ref: 'object:8389@3003,3372' };
    const BY_THE_CACTUS = { at: { x: 3315, y: 3200 }, object: 'rs:object/7771', ref: 'object:7771@3315,3202' };
    const LOOKED_AFTER = ['Would you look after my crops for me?'];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;

    const farm = () => farmOf(q.me());
    const patch = (object: string): Patch => patchOf(farm(), object);
    /** A patch as it would be after all that led to it, shown to the player. */
    const has = async (object: string, what: Partial<Patch> = {}): Promise<void> => {
        farm().patches[object] = { weeds: 0, stage: 0, ...what };
        showsAll(q.me());
        await time.advance(1);
    };
    const later = async (minutes: number): Promise<void> => {
        hasten(farm(), minutes);
        await time.advance(12);
    };
    const said = (seen: Observation[]): string =>
        seen
            .filter(({ type }) => type === 'message.ReceiveChatboxMessage')
            .map(({ message }) => String(message))
            .join(' ');
    /** What is said from a click until it is so, and in the tick after. */
    const saidUntil = async (done: () => boolean, ticks = 30): Promise<string> => {
        const seen = await q.until(done, ticks);
        expect(done()).toBe(true);
        return said([...seen, ...(await time.advance(1)).observations]);
    };
    const comes = async (at: { x: number; y: number }, items: Record<string, number>): Promise<void> => {
        q.me().inventory.clear();
        q.give(items);
        await q.goTo(at);
    };
    const experience = (): number => q.me().skills.farming.exp;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1875, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: FARM, skills: { farming: 80, hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('2: weeds are raked out for a little experience', async () => {
        await comes(FARM, { 'rs:rake': 1 });
        await has(ALLOTMENT.object, { weeds: 3 });
        const before = experience();
        await q.uses('rs:rake', ALLOTMENT.ref);
        await saidUntil(() => patch(ALLOTMENT.object).weeds === 0);
        expect([q.held('rs:weeds'), experience() - before]).toEqual([3, 12]);
    }, 180_000);

    it('3, 7 and 18: one herb seed, with a dibber, is herbs to pick after more than an hour', async () => {
        await comes(FARM, { 'rs:guam_seed': 2 });
        await has(HERBS.object);
        await q.uses('rs:guam_seed', HERBS.ref);
        await time.advance(6);
        expect([q.held('rs:guam_seed'), patch(HERBS.object).crop]).toEqual([2, undefined]);

        q.give({ 'rs:seed_dibber': 1 });
        const before = experience();
        await q.uses('rs:guam_seed', HERBS.ref);
        await saidUntil(() => patch(HERBS.object).crop === 'guam');
        expect([q.held('rs:guam_seed'), experience() - before]).toEqual([1, 11]);

        // Nothing falls ill of what is looked after: no gardener looks after herbs, but an illness is not what is asked here
        patch(HERBS.object).paid = true;
        await later(59);
        expect(patch(HERBS.object).stage).toBeLessThan(crops.get('guam')!.stages);
        await later(21);
        expect(patch(HERBS.object).stage).toBe(crops.get('guam')!.stages);

        // They are picked by hand, and yet not without a spade: so it is in OSRS, by its wiki and a recording
        await clickInView(player, time, HERBS.ref, 'Pick');
        expect(said((await time.advance(6)).observations)).toContain('You need a spade to do that.');
        q.give({ 'rs:spade': 1 });
        const grown = experience();
        await clickInView(player, time, HERBS.ref, 'Pick');
        const lines = await saidUntil(() => patch(HERBS.object).crop === undefined, 200);
        expect(lines).toContain('You begin to harvest the herb patch.');
        expect(lines).toContain('The herb patch is now empty.');
        expect(q.held('rs:grimy_guam')).toBeGreaterThanOrEqual(3);
        expect(experience() - grown).toBeCloseTo(q.held('rs:grimy_guam') * 12.5, 0);
    }, 600_000);

    it('4: a tree does not go into the ground as a seed, and its seedling grows in the bank as well', async () => {
        await comes(FALADOR_PARK.at, { 'rs:acorn': 1, 'rs:seed_dibber': 1, 'rs:spade': 1 });
        await has(FALADOR_PARK.object);
        await q.uses('rs:acorn', FALADOR_PARK.ref);
        await time.advance(6);
        expect([q.held('rs:acorn'), patch(FALADOR_PARK.object).crop]).toEqual([1, undefined]);

        const { bank } = q.me();
        bank.add({ itemId: gameId('rs:oak_seedling:5364'), amount: 1 });
        await time.advance(12);
        await later(5);
        expect([bank.amount(gameId('rs:oak_seedling:5364')), bank.amount(gameId('rs:oak_sapling'))]).toEqual([0, 1]);
    }, 300_000);

    it('6: potatoes give 8 to plant', async () => {
        await comes(FARM, { 'rs:potato_seed': 3, 'rs:seed_dibber': 1 });
        await has(ALLOTMENT.object);
        const before = experience();
        await q.uses('rs:potato_seed', ALLOTMENT.ref);
        await saidUntil(() => patch(ALLOTMENT.object).crop === 'potato');
        expect([q.held('rs:potato_seed'), experience() - before]).toEqual([0, 8]);
    }, 180_000);

    it('8: a patch is treated with supercompost', async () => {
        await comes(FARM, { 'rs:super_compost': 1 });
        await has(HERBS.object);
        await q.uses('rs:super_compost', HERBS.ref);
        expect(await saidUntil(() => patch(HERBS.object).compost === 'supercompost')).toContain(
            'You treat the herb patch with supercompost.',
        );
    }, 180_000);

    it('9: a tree that is ill is pruned with secateurs, and plant cure is not for it', async () => {
        await comes(FALADOR_PARK.at, { 'rs:plant_cure': 1, 'rs:secateurs': 1 });
        await has(FALADOR_PARK.object, { crop: 'oak', stage: 2, health: 'ill' });
        await q.uses('rs:plant_cure', FALADOR_PARK.ref);
        await time.advance(6);
        expect([q.held('rs:plant_cure'), patch(FALADOR_PARK.object).health]).toEqual([1, 'ill']);
        const journal = keepJournal(q.me());
        await q.uses('rs:secateurs', FALADOR_PARK.ref);
        await saidUntil(() => patch(FALADOR_PARK.object).health === undefined);
        expect(patch(FALADOR_PARK.object).crop).toBe('oak');
        // The movement, and its end three ticks on (OSRS 1692, t349 and t352)
        const [cuts, ends, ...more] = journal.filter(({ what }) => what === 'gesture');
        expect([cuts.detail, ends.detail, ends.tick - cuts.tick, more]).toEqual([2275, -1, 3, []]);
    }, 300_000);

    it('10: a spade clears what has died', async () => {
        await comes(FARM, { 'rs:spade': 1 });
        await has(HERBS.object, { crop: 'guam', stage: 2, health: 'dead' });
        await q.uses('rs:spade', HERBS.ref);
        const lines = await saidUntil(() => patch(HERBS.object).crop === undefined);
        expect(lines).toContain('You start digging the farming patch...');
        expect(lines).toContain('You have successfully cleared this patch for new crops.');
    }, 180_000);

    it('12: which flower keeps which crop well', () => {
        const keeps = (flower: Partial<Patch>, crop: string): boolean =>
            isKeptWell(
                {
                    early: 0,
                    patches: { [FLOWERS.object]: { weeds: 0, stage: 4, ...flower }, [ALLOTMENT.object]: { weeds: 0, stage: 1, crop } },
                },
                ALLOTMENT.object,
            );
        const plants = ['onion', 'potato', 'tomato', 'cabbage', 'watermelon', 'sweetcorn'];
        const keptBy = (flower: Partial<Patch>) => plants.filter(crop => keeps(flower, crop));
        expect(keptBy({ crop: 'marigold' })).toEqual(['onion', 'potato', 'tomato']);
        expect(keptBy({ crop: 'rosemary' })).toEqual(['cabbage']);
        expect(keptBy({ crop: 'nasturtium' })).toEqual(['watermelon']);
        expect(keptBy({ stage: 0, scarecrow: true })).toEqual(['sweetcorn']);
    });

    it('13 and 14: a gardener wants a sack of potatoes for onions, 25 coconuts for a magic tree, and speaks of no herbs or flowers', async () => {
        await comes(FARM, { 'rs:potatoes_10': 1 });
        await has('rs:object/8550', { crop: 'onion', stage: 1 });
        await has(HERBS.object, { crop: 'guam', stage: 1 });
        await has(FLOWERS.object, { crop: 'marigold', stage: 1 });
        const elstan = await q.talksTo('rs:elstan', [...LOOKED_AFTER, 'The north-western allotment.', "Okay, it's a deal."]);
        expect(elstan).toContain('one sack of potatoes');
        expect(elstan.toLowerCase()).not.toMatch(/herb|flower/);
        expect([q.held('rs:potatoes_10'), patch('rs:object/8550').paid, patch(HERBS.object).paid]).toEqual([0, true, undefined]);

        await comes(FALADOR_PARK.at, { 'rs:coconut': 25 });
        await has(FALADOR_PARK.object, { crop: 'magic', stage: 1 });
        const heskel = await q.talksTo('rs:heskel', [...LOOKED_AFTER, "Okay, it's a deal."]);
        expect(heskel).toContain('25 coconuts');
        expect([q.held('rs:coconut'), patch(FALADOR_PARK.object).paid]).toEqual([0, true]);
    }, 600_000);

    it('19: a cactus is examined, and its spines are picked with care', async () => {
        await comes(BY_THE_CACTUS.at, {});
        await has(BY_THE_CACTUS.object, { crop: 'cactus', stage: crops.get('cactus')!.stages, fruit: 3 });
        const jingles = jest.spyOn(q.me().music, 'jingle');
        await clickInView(player, time, BY_THE_CACTUS.ref, 'Check-health');
        expect(await saidUntil(() => patch(BY_THE_CACTUS.object).checked === true)).toContain(
            'You examine the cactus for signs of disease and find that it is in perfect health.',
        );
        expect(jingles.mock.calls.filter(([jingle]) => jingle === 'rs:jingle_9')).toHaveLength(1);
        jingles.mockRestore();
        await clickInView(player, time, BY_THE_CACTUS.ref, 'Pick-spine');
        expect(await saidUntil(() => q.held('rs:cactus_spine') === 1)).toContain('You carefully pick a spine from the cactus.');
    }, 300_000);

    it('20: an amulet of nature tells when its one patch is grown, and when it has died', async () => {
        const HUM = 'A low hum resonates from the Amulet of Nature';
        const rubs = async (): Promise<string> => {
            await q.clicksItem('rs:amulet_of_nature', 'Rub');
            return talkThrough(player, time);
        };
        /** Worn, it hums; it is rubbed in the pack. */
        const humsAt = async (minutes: number): Promise<string> => {
            await q.clicksItem('rs:amulet_of_nature', 'Wear');
            await time.advance(2);
            hasten(farm(), minutes);
            const lines = said((await time.advance(12)).observations);
            q.me().equipment.clear();
            q.give({ 'rs:amulet_of_nature': 1 });
            await time.advance(1);
            return lines;
        };
        await comes(FARM, { 'rs:amulet_of_nature': 1 });
        await has(FLOWERS.object, { crop: 'marigold', stage: 3, paid: true, due: Date.now() + 600_000 });
        await has(HERBS.object, { crop: 'guam', stage: 1, health: 'ill', due: Date.now() + 6_000_000 });
        await q.uses('rs:amulet_of_nature', FLOWERS.ref);
        await time.advance(5);
        expect(await humsAt(11)).toContain(HUM);
        expect(patch(FLOWERS.object).stage).toBe(4);
        expect(await rubs()).toContain('Your patch has now grown to fruition, my friend.');

        // Bound to the herbs, it is not to the flowers any more
        await q.uses('rs:amulet_of_nature', HERBS.ref);
        await time.advance(5);
        expect(await humsAt(100)).toContain(HUM);
        expect(patch(HERBS.object).health).toBe('dead');
        const told = await rubs();
        expect(told).toContain('I am bound to your herb patch in Falador.');
        expect(told).toContain('I am afraid that your patch has died, my friend.');
    }, 600_000);
});
