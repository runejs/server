import { findItem } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The Holy Grail and Merlin's Crystal items a Camelot quest hands out, given by key: each reaches the pack under its
 * cache name, the quest items can't be traded, and the holy symbol is worn.
 */
describe('Grail and Merlin items', () => {
    const INVENTORY_TAB = 3;
    const ITEMS: Array<[key: string, name: string, tradable: boolean]> = [
        ['rs:holy_table_napkin', 'Holy table napkin', false],
        ['rs:magic_whistle', 'Magic whistle', false],
        ['rs:grail_bell', 'Grail bell', false],
        ['rs:magic_gold_feather', 'Magic gold feather', false],
        ['rs:holy_grail', 'Holy grail', false],
        ['rs:black_candle', 'Black candle', false],
        ['rs:lit_black_candle', 'Lit black candle', false],
        ['rs:poison_chalice', 'Poison chalice', true],
        ['rs:holy_symbol', 'Holy symbol', true],
    ];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let given: boolean[];
    let packNames: Array<string | null>;
    let wornAtNeck: number | undefined;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 4 });
        scene.placePlayer({ skills: { prayer: 1 } });
        ({ player, time } = await scene.begin());
        const server = scene.world.findPlayer(scene.username)!;

        given = ITEMS.map(([key]) => server.giveItem(key));
        await time.advance(2);
        packNames = (await player.look(0)).inventory.map(item => item.name);

        await player.openTab(INVENTORY_TAB);
        await time.advance(2);
        const symbolSlot = ITEMS.findIndex(([key]) => key === 'rs:holy_symbol');
        await player.click(`item:${symbolSlot}`, 'Wear');
        await time.advance(3);
        wornAtNeck = server.getEquippedItem('neck')?.itemId;
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('gives every item by its key', () => {
        expect(given).toEqual(ITEMS.map(() => true));
        expect(packNames).toEqual(ITEMS.map(([, name]) => name));
    });

    it('keeps the quest items untradeable', () => {
        expect(ITEMS.map(([key]) => findItem(key)?.tradable)).toEqual(ITEMS.map(([, , tradable]) => tradable));
    });

    it('wears the holy symbol', () => {
        expect(wornAtNeck).toBe(1718);
    });
});
