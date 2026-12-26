import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import * as statRandom from '@engine/world/skill-util/stat-random';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** What the second reading of firemaking and woodcutting found: firelighters, fire arrows, banks, and the wrong tool. */
describe('firemaking, the second reading', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let said: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    const lines = () => said.mock.calls.map(([line]) => String(line)).filter(line => !line.includes('music track'));
    const has = (key: string) => self().inventory.amount(gameId(key));

    const start = async (at: [number, number, number?], ...keys: [string, number?][]) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        self().teleport(new Position(at[0], at[1], at[2] ?? 0));
        for (const [key, amount] of keys) {
            self().giveItem({ itemId: gameId(key), amount: amount ?? 1 });
        }
        await player.openTab(3);
        await time.advance(3);
        said.mockClear();
    };
    const useOn = async (item: string, target: string) => {
        await player.click(item, 'Use');
        await time.advance(1);
        await player.click(target, (await player.menuFor(target)).menu.find(({ option }) => option.startsWith('Use'))!.option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 111 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { woodcutting: 60, firemaking: 50 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
    }, 180_000);

    afterAll(async () => {
        said.mockRestore();
        await scene.destroy();
    });

    it.each([
        ['red', 11404],
        ['green', 11405],
        ['blue', 11406],
    ])('coats logs %s, and they always catch and burn so', async (colour, fire) => {
        const roll = jest.spyOn(statRandom, 'statRandom').mockReturnValue(false);
        await start([3226, 3228], ['rs:tinderbox'], [`rs:${colour}_firelighter`, 2], ['rs:logs']);
        await useOn('item:1', 'item:2');
        await time.advance(1);
        expect(lines()).toEqual([`You coat the logs with the ${colour} chemicals.`]);
        expect([has(`rs:${colour}_firelighter`), has('rs:logs'), has(`rs:${colour}_logs`)]).toEqual([1, 0, 1]);
        const before = self().skills.firemaking.exp;
        await useOn('item:0', 'item:2');
        await time.advance(6);
        roll.mockRestore();
        expect(lines().slice(1)).toEqual(['You attempt to light the logs.', 'The fire catches and the logs begin to burn.']);
        expect(self().skills.firemaking.exp - before).toBeCloseTo(50);
        expect((await player.look(5)).entities.some(({ type, id, name }) => type === 'object' && id === fire && name === 'Fire')).toBe(
            true,
        );
        // Out before the next
        await time.advance(205);
    });

    it('lights logs that lie on the ground by their own option', async () => {
        await start([3226, 3228], ['rs:tinderbox']);
        self().instance.spawnWorldItem({ itemId: gameId('rs:logs'), amount: 1 }, self().position.copy(), { owner: self() });
        await time.advance(2);
        const logs = (await player.look(2)).groundItems.find(({ id }) => id === gameId('rs:logs'));
        const roll = jest.spyOn(statRandom, 'statRandom').mockReturnValue(true);
        await player.click(logs!.ref, 'Light');
        await time.advance(6);
        roll.mockRestore();
        expect(lines()).toContain('You attempt to light the logs.');
        expect(lines()).toContain('The fire catches and the logs begin to burn.');
        expect((await player.look(5)).groundItems.some(({ id }) => id === gameId('rs:logs'))).toBe(false);
        // Out before the next
        await time.advance(205);
    });

    it('lights fire arrows one at a time, with a tinderbox', async () => {
        await start([3226, 3228], ['rs:tinderbox'], ['rs:bronze_fire_arrows', 3]);
        await useOn('item:0', 'item:1');
        await time.advance(1);
        expect(lines()).toEqual(['You light the cloth wrapped arrow head.']);
        expect([has('rs:bronze_fire_arrows'), has('rs:bronze_fire_arrows_lit')]).toEqual([2, 1]);
    });

    it("lights no fire in Lumbridge Castle's bank", async () => {
        await start([3208, 3219, 2], ['rs:tinderbox'], ['rs:logs']);
        await useOn('item:0', 'item:1');
        await time.advance(2);
        expect(lines()).toEqual(["You can't light a fire here."]);
        expect(has('rs:logs')).toBe(1);
    });

    it('does nothing with a machete on an ordinary tree', async () => {
        await start([3218, 3243], ['rs:machete'], ['rs:rune_axe']);
        const tree = (await player.look(6)).entities.find(({ type, id }) => type === 'object' && id === 1276)!;
        await useOn('item:0', tree.ref);
        await time.advance(8);
        expect(lines()).toEqual(['Nothing interesting happens.']);
    });
});
