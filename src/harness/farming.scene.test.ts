import { gameId } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { farmOf } from '@plugins/skills/farming/acts';
import { type Patch, hasten, patchOf } from '@plugins/skills/farming/farm';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/**
 * Farming at the patches south of Falador (plans/server/review/farming.md, part 1): a patch raked, treated, sown, watered and harvested; a
 * herb that falls ill, is cured, dies and is dug out; and what grows while its farmer is away.
 */
const PATH = new Position(3056, 3307, 0);
const ALLOTMENT = { object: 'rs:object/8551', ref: 'object:8551@3058,3307' };
const HERB = { object: 'rs:object/8150', ref: 'object:8150@3058,3311' };
const FLOWER = { object: 'rs:object/7847', ref: 'object:7847@3054,3307' };

describe('farming', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const patch = (object: string): Patch => patchOf(farmOf(me()), object);
    const until = async (done: () => boolean, ticks: number): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks && !done(); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(done()).toBe(true);
        return seen;
    };
    const said = (seen: Observation[]): string[] =>
        seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    const uses = async (key: string, ref: string): Promise<void> => {
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${me().inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const { menu } = await player.menuFor(ref);
        await player.click(ref, menu.find(({ option }) => option.startsWith('Use'))!.option);
    };
    /** What the player's own client has the patch called. */
    const called = async (ref: string): Promise<string> =>
        (await player.menuFor(ref)).menu.map(({ option, target }) => `${option} ${target}`).join(' | ');
    /** So much later, by the world's clock. */
    const later = async (minutes: number): Promise<void> => {
        hasten(farmOf(me()), minutes);
        await time.advance(12);
    };
    /** Grown in its four stages of so many minutes, cured whenever it falls ill. */
    const grows = async ({ object, ref }: typeof HERB, minutes: number): Promise<void> => {
        for (let stages = 0; stages < 12 && patch(object).stage < 4; stages++) {
            await later(minutes);
            if (patch(object).health === 'ill') {
                await uses('rs:plant_cure', ref);
                await until(() => patch(object).health === undefined, 12);
            }
            expect(patch(object).health).toBeUndefined();
        }
        expect(patch(object).stage).toBe(4);
    };
    const give = (items: Record<string, number>): void =>
        Object.entries(items).forEach(([key, amount]) => me().giveItem({ itemId: gameId(key), amount }));
    /** Raked, whatever has grown on it. */
    const weeded = (object: string): void => {
        farmOf(me()).patches[object] = { weeds: 0, stage: 0 };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2230 });
        scene.placePlayer({ at: PATH, skills: { farming: 50, hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
    }, 300_000);

    beforeEach(async () => {
        me().interfaceState.closeAllSlots();
        me().inventory.clear();
        me().teleport(PATH.copy());
        await time.advance(3);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('is a patch raked, treated, sown, watered and harvested', async () => {
        const { object, ref } = ALLOTMENT;
        give({
            'rs:rake': 1,
            'rs:compost': 1,
            'rs:potato_seed': 5,
            'rs:seed_dibber': 1,
            'rs:watering_can_2': 1,
            'rs:spade': 1,
            'rs:plant_cure': 3,
        });
        expect(await called(ref)).toContain('Inspect');
        // Not before the weeds are out
        await uses('rs:potato_seed', ref);
        expect(said((await time.advance(6)).observations)).toContain('This patch needs weeding first.');
        expect(patch(object).crop).toBeUndefined();
        await uses('rs:rake', ref);
        const raking = await until(() => patch(object).weeds === 0, 24);
        const swings = raking.filter(o => o.type === 'self.animation' && Number(o.id) === 2273).map(o => o.tick);
        expect(swings.slice(1).map((tick, index) => tick - swings[index])).toEqual([4, 4]);
        expect(held('rs:weeds')).toBe(3);
        await time.advance(2);

        await uses('rs:compost', ref);
        expect(
            said(await until(() => patch(object).compost !== undefined, 10)).concat(said((await time.advance(1)).observations)),
        ).toContain('You treat the allotment with compost.');
        expect([held('rs:compost'), held('rs:bucket')]).toEqual([0, 1]);

        await uses('rs:potato_seed', ref);
        const sowing = await until(() => patch(object).crop === 'potato', 10);
        expect(said(sowing).concat(said((await time.advance(1)).observations))).toContain('You plant 3 potato seeds in the allotment.');
        expect(held('rs:potato_seed')).toBe(2);
        expect(await called(ref)).toContain('Potato seed');

        await uses('rs:watering_can_2', ref);
        await until(() => patch(object).watered === true, 10);
        expect(held('rs:watering_can_1')).toBe(1);
        await time.advance(3);

        await grows(ALLOTMENT, 10);
        const experience = me().skills.farming.exp;
        await clickInView(player, time, ref, 'Harvest');
        const harvest = await until(() => patch(object).crop === undefined, 160);
        const digs = harvest.filter(o => o.type === 'self.animation' && Number(o.id) === 830).map(o => o.tick);
        expect(new Set(digs.slice(1).map((tick, index) => tick - digs[index]))).toEqual(new Set([3]));
        // Four at the least, for one that was treated
        expect(held('rs:potato')).toBeGreaterThanOrEqual(4);
        expect(me().skills.farming.exp - experience).toBeCloseTo(held('rs:potato') * 9, 0);
        expect(said(harvest).concat(said((await time.advance(1)).observations))).toContain('The allotment is now empty.');
        expect(patch(object).compost).toBeUndefined();
    }, 600_000);

    it('is a herb that falls ill, and is dug out when it has died', async () => {
        const { object, ref } = HERB;
        give({ 'rs:guam_seed': 1, 'rs:seed_dibber': 1, 'rs:plant_cure': 1, 'rs:spade': 1 });
        weeded(object);
        await uses('rs:guam_seed', ref);
        await until(() => patch(object).crop === 'guam', 20);
        Object.assign(patch(object), { stage: 1, health: 'ill' });
        await later(0);
        await uses('rs:plant_cure', ref);
        await until(() => patch(object).health === undefined, 12);
        expect([held('rs:plant_cure'), held('rs:vial')]).toEqual([0, 1]);

        Object.assign(patch(object), { health: 'ill' });
        await later(60);
        expect(patch(object).health).toBe('dead');
        await uses('rs:spade', ref);
        const digging = await until(() => patch(object).crop === undefined, 14);
        const digs = digging.filter(o => o.type === 'self.animation' && Number(o.id) === 830).map(o => o.tick);
        expect(digs[1] - digs[0]).toBe(3);
        expect(patch(object).weeds).toBe(0);
    }, 300_000);

    it("is a gout tuber planted in a herb patch, and its goutweed picked with a spade at one's side", async () => {
        const { object, ref } = HERB;
        give({ 'rs:gout_tuber': 1, 'rs:seed_dibber': 1, 'rs:plant_cure': 4 });
        weeded(object);
        const before = me().skills.farming.exp;
        await uses('rs:gout_tuber', ref);
        const planting = await until(() => patch(object).crop === 'goutweed', 20);
        expect(said(planting).concat(said((await time.advance(1)).observations))).toContain('You plant a gout tuber in the herb patch.');
        expect(held('rs:gout_tuber')).toBe(0);
        expect(me().skills.farming.exp - before).toBeCloseTo(105, 0);
        expect(await called(ref)).toContain('Goutweed');

        await grows(HERB, 20);
        await clickInView(player, time, ref, 'Pick');
        expect(said((await time.advance(6)).observations)).toContain('You need a spade to do that.');
        expect(held('rs:goutweed')).toBe(0);
        give({ 'rs:spade': 1 });
        const grown = me().skills.farming.exp;
        await clickInView(player, time, ref, 'Pick');
        await until(() => patch(object).crop === undefined, 160);
        // Three at the least, for one that was not treated
        expect(held('rs:goutweed')).toBeGreaterThanOrEqual(3);
        expect(me().skills.farming.exp - grown).toBeCloseTo(held('rs:goutweed') * 45, 0);
    }, 300_000);

    it('asks before it digs out what lives', async () => {
        const { object, ref } = FLOWER;
        give({ 'rs:limpwurt_seed': 1, 'rs:seed_dibber': 1, 'rs:spade': 1 });
        weeded(object);
        await uses('rs:limpwurt_seed', ref);
        await until(() => patch(object).crop === 'limpwurt', 20);
        await uses('rs:spade', ref);
        await talk.until('Are you sure you want to dig up this patch?', 12);
        await talk.through(['No, I want to leave it as it is.']);
        await time.advance(8);
        expect(patch(object).crop).toBe('limpwurt');
        // It grows, and is there when they come back
        Object.assign(patch(object), { stage: 3 });
        hasten(farmOf(me()), 5);
        await scene.relog(time);
        await time.advance(3);
        expect(patch(object)).toMatchObject({ crop: 'limpwurt', stage: 4 });
        await clickInView(player, time, ref, 'Pick');
        await until(() => held('rs:limpwurt_root') === 3, 14);
        expect(patch(object)).toMatchObject({ weeds: 0, stage: 0 });
    }, 300_000);
});
