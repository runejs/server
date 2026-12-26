import { findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { loadPlayerSave } from '@engine/world/actor/player/player-data';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { buyFromShop, sellToShop } from '@plugins/items/shopping/shop-trade';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { expectServerError } from './util/server-errors';

/**
 * What goes from one player to another is in one of their saves and in one alone, by whatever way it went, when the one who has it now logs out and the server
 * is killed right after: before everybody was saved together, the one who gave it had it still, in their save of up to a minute ago.
 */
describe('a thing that goes from one player to another, and the server killed after', () => {
    const SWORD = gameId('rs:rune_scimitar');
    const COINS = gameId('rs:coins');
    const FIELD = { x: 3236, y: 3230 };
    const PRICE = 50_000;

    let scene: Scene;
    let time: Lockstep;
    let giver: PlayerChannel;
    let taker: PlayerChannel;

    const online = (username: string): Player => scene.world.findPlayer(username)!;
    const one = (): Player => online(scene.username);
    const other = (): Player => online(scene.secondUsername);
    const savedSwords = (username: string): number => {
        const { inventory, equipment, bank } = loadPlayerSave(username)!;
        return [...inventory, ...equipment, ...bank].filter(item => item?.itemId === SWORD).length;
    };

    beforeEach(async () => {
        scene = await Scene.create({ seed: 837 });
        scene.placePlayer({ at: FIELD, skills: { hitpoints: 40 }, inventory: [SWORD] });
        scene.placeSecondPlayer({ at: { x: FIELD.x + 1, y: FIELD.y }, inventory: [{ itemId: COINS, amount: PRICE }] });
        const begun = await scene.begin();
        ({ time, player: giver } = begun);
        taker = begun.second!;
        // The minute's save, in which the first has it still
        one().save();
        expect([scene.username, scene.secondUsername].map(savedSwords)).toEqual([1, 0]);
    }, 240_000);

    afterEach(async () => {
        jest.restoreAllMocks();
        await scene.destroy();
    });

    /** The one who has it logs out; and the server is killed, so that nobody else is saved any more. */
    const isKilledAfterTheTakerLeft = async (): Promise<void> => {
        expect(other().inventory.amount(SWORD)).toBe(1);
        other().logout();
        const fs: typeof import('fs') = jest.requireActual('fs');
        const refused = (): never => {
            throw new Error('the server has been killed');
        };
        const disk = [jest.spyOn(fs, 'writeFileSync'), jest.spyOn(fs, 'renameSync')];
        disk.forEach(spy => spy.mockImplementation(refused));
        expectServerError(/the server has been killed/, /^Error saving player data for /, /saves could not be written together/);
        one().logout();
        disk.forEach(spy => spy.mockRestore());
        expect([scene.username, scene.secondUsername].map(savedSwords)).toEqual([0, 1]);
        await scene.login(time);
        expect(one().inventory.amount(SWORD)).toBe(0);
    };

    const picksUp = async (at: { x: number; y: number }): Promise<void> => {
        let lying: { ref: string } | undefined;
        // Shown to others only after a while
        for (let tick = 0; tick < 130 && !lying; tick++) {
            await time.advance(1);
            lying = (await taker.look(5)).groundItems.find(({ id, at: tile }) => id === SWORD && tile.x === at.x && tile.y === at.y);
        }
        await taker.click(lying!.ref, 'Take');
        await time.advance(4);
    };

    it('dropped by the one, picked up by the other', async () => {
        const { x, y } = one().position;
        await giver.click(`item:${one().inventory.findIndex(SWORD)}`, 'Drop');
        await time.advance(2);
        expect(one().inventory.amount(SWORD)).toBe(0);
        await picksUp({ x, y });
        await isKilledAfterTheTakerLeft();
    }, 240_000);

    it("a dead player's, taken by the one who stood by", async () => {
        const { x, y } = one().position;
        // Three things more are kept than what is worth less
        [...Array(3)].forEach(() => one().giveItem('rs:dragon_longsword'));
        dealDamage(one(), { damage: hitpointsOf(one()) });
        await time.advance(9);
        expect(one().inventory.amount(SWORD)).toBe(0);
        await picksUp({ x, y });
        await isKilledAfterTheTakerLeft();
    }, 240_000);

    it('sold to a shop by the one, bought there by the other', async () => {
        const shop = findShop('rs:shop/generalshop1')!;
        // The buying and selling itself, whose clicks are shops-trade's: here it is the stock between that is in no save
        sellToShop(one(), shop, SWORD, 1);
        expect(one().inventory.amount(SWORD)).toBe(0);
        const slot = shop.container.findIndex(SWORD);
        buyFromShop(other(), shop, slot, SWORD, 1);
        await time.advance(1);
        await isKilledAfterTheTakerLeft();
    }, 240_000);

    it('is with neither twice nor lost as the server stops in order, in the middle of it', async () => {
        const at = new Position(FIELD.x, FIELD.y, 0);
        one().teleport(at);
        await giver.click(`item:${one().inventory.findIndex(SWORD)}`, 'Drop');
        await time.advance(2);
        await picksUp(at);
        scene.world.kickAllPlayers();
        expect([scene.username, scene.secondUsername].map(savedSwords)).toEqual([0, 1]);
    }, 240_000);
});
