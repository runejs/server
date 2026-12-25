import { gameId } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { farmOf } from '@plugins/skills/farming/acts';
import { binOf } from '@plugins/skills/farming/bins';
import { hasten } from '@plugins/skills/farming/farm';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * What stands beside the patches south of Falador (plans/server/review/farming.md, part 2): the leprechaun's shed, filled and emptied by its
 * two windows, a compost bin from the first weed to the last bucket, and a sack.
 */
const BY_THE_BIN = new Position(3056, 3311, 0);
const BIN = { object: 'rs:object/7836', ref: 'object:7836@3056,3312' };
/** How far apart the cells of the two windows' grids are, by the cache. */
const APART: Record<number, Record<number, [across: number, down: number]>> = {
    125: { 67: [96, 64], 68: [96, 32] },
    126: { 0: [111, 48], 1: [111, 48] },
};

describe("the farmer's shed and bin", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const give = (items: Record<string, number>): void => {
        for (const [key, amount] of Object.entries(items)) {
            for (let given = 0; given < amount; given++) {
                me().giveItem(gameId(key));
            }
        }
    };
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
    /** An item in one of the shed's windows, by its column and row, and its option. */
    const moves = async (widget: number, container: number, [column, row]: [number, number], option: string): Promise<void> => {
        const { widgets } = await player.interfaces();
        const grid = Object.values(widgets)
            .flat()
            .find(shown => shown?.id === (widget << 16) + container)!;
        const [across, down] = APART[widget][container];
        await player.menuPick(grid.x + column * across + 16, grid.y + row * down + 16, option);
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2231, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BY_THE_BIN, skills: { farming: 50, hitpoints: 50 } });
        ({ player, time } = await scene.begin());
    }, 300_000);

    beforeEach(async () => {
        me().interfaceState.closeAllSlots();
        me().inventory.clear();
        me().teleport(BY_THE_BIN.copy());
        await time.advance(3);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('is a shed any leprechaun opens', async () => {
        give({ 'rs:rake': 2, 'rs:watering_can_3': 1, 'rs:bucket': 6 });
        const leprechaun = (await player.look(20)).entities.find(({ name }) => name === 'Tool Leprechaun')!;
        await clickInView(player, time, leprechaun.ref, 'Exchange');
        await until(() => me().interfaceState.widgetOpen('screen', 125) && me().interfaceState.widgetOpen('tabarea', 126), 25);
        await time.advance(1);
        await moves(126, 0, [0, 0], 'Store');
        await moves(126, 0, [0, 2], 'Store');
        await moves(126, 1, [0, 0], 'Store All');
        expect([held('rs:rake'), held('rs:watering_can_3'), held('rs:bucket')]).toEqual([1, 0, 0]);
        // One rake and no more
        await moves(126, 0, [0, 0], 'Store');
        expect(held('rs:rake')).toBe(1);
        expect(farmOf(me()).shed).toMatchObject({ rake: 1, can: 4, buckets: 6 });

        await moves(125, 67, [1, 1], 'Remove');
        await moves(125, 68, [0, 0], 'Remove 5');
        expect([held('rs:watering_can_3'), held('rs:bucket')]).toEqual([1, 5]);
        expect(farmOf(me()).shed).toMatchObject({ can: 0, buckets: 1 });
    }, 300_000);

    it('is a bin, from the first weed to the last bucket', async () => {
        give({ 'rs:weeds': 15, 'rs:bucket': 2 });
        await uses('rs:weeds', BIN.ref);
        await until(() => binOf(farmOf(me()), BIN.object)?.amount === 1, 12);
        expect(held('rs:weeds')).toBe(14);
        // The others are all alike
        farmOf(me()).bins = { [BIN.object]: { contents: 'compost', amount: 14 } };
        await uses('rs:weeds', BIN.ref);
        await until(() => binOf(farmOf(me()), BIN.object)?.amount === 15, 12);
        await clickInView(player, time, BIN.ref, 'Close');
        const shutting = await until(() => binOf(farmOf(me()), BIN.object)?.rotsUntil !== undefined, 12);
        expect(said([...shutting, ...(await time.advance(1)).observations])).toEqual(
            expect.arrayContaining(['You close the compost bin.', 'The contents have begun to rot.']),
        );
        await clickInView(player, time, BIN.ref, 'Open');
        expect(said((await time.advance(4)).observations)).toContain("The vegetation hasn't finished rotting yet.");
        hasten(farmOf(me()), 50);
        await clickInView(player, time, BIN.ref, 'Open');
        await until(() => binOf(farmOf(me()), BIN.object)?.isOpened === true, 12);
        await time.advance(1);
        const before = me().skills.farming.exp;
        await uses('rs:bucket', BIN.ref);
        const filling = await until(() => held('rs:compost') === 1, 12);
        filling.push(...(await time.advance(1)).observations);
        expect(filling.map(o => o.message)).toContain('You fill a bucket with compost.');
        expect(me().skills.farming.exp - before).toBeCloseTo(4.5, 1);
        farmOf(me()).bins![BIN.object].amount = 1;
        await uses('rs:bucket', BIN.ref);
        await until(() => held('rs:compost') === 2, 12);
        expect(binOf(farmOf(me()), BIN.object)).toBeUndefined();
    }, 300_000);

    it('is a sack that is filled, and gives them back one by one', async () => {
        give({ 'rs:empty_sack': 1, 'rs:onion': 12 });
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${me().inventory.findIndex(gameId('rs:empty_sack'))}`, 'Fill');
        await time.advance(2);
        expect([held('rs:onions_10'), held('rs:onion')]).toEqual([1, 2]);
        await player.click(`item:${me().inventory.findIndex(gameId('rs:onions_10'))}`, 'Remove-one');
        await time.advance(2);
        expect([held('rs:onions_9'), held('rs:onion')]).toEqual([1, 3]);
    }, 120_000);
});
