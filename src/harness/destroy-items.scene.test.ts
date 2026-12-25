import { findItem, itemMap } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { DESTROY_BOX, replacementLines } from '@plugins/items/destroy-item.plugin';
import * as data from '../../data/config/destroy-lines.json';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * An inventory item's last option through the client: Destroy asks in the 435's own box and leaves nothing on the ground, a
 * bloated toad's Release lets it go, and Drop still drops.
 */
describe('the last option on an item', () => {
    const KEY = 'rs:silverlight_key';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let said: jest.SpyInstance;
    let sounds: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = () => self().inventory.items.filter(Boolean).length;
    const onGround = () =>
        self()
            .instance.getTileModifications(self().position)
            .mods.worldItems.map(({ itemId }) => itemId);
    const carry = async (...keys: string[]) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        keys.forEach(key => self().giveItem(gameId(key)));
        await time.advance(2);
        said.mockClear();
        sounds.mockClear();
    };
    const box = async () => ((await player.interfaces()).widgets.chatbox ?? []).filter(({ visible }) => visible);
    const answer = async (text: 'Yes.' | 'No.') => {
        await player.click((await box()).find(widget => widget.text === text)!.ref);
        await time.advance(2);
        expect((await player.look(0)).interfaces.chatbox).toBeNull();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 101 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, rights: 'admin' });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
        sounds = jest.spyOn(self().outgoingPackets, 'playSound');
    }, 180_000);

    afterAll(async () => {
        said.mockRestore();
        sounds.mockRestore();
        await scene.destroy();
    });

    it('asks before destroying, says how to get the item back, and keeps it on No', async () => {
        await carry(KEY);
        await player.click('item:0', 'Destroy');
        await time.advance(2);
        const texts = (await box()).map(({ text }) => text);
        expect(texts).toEqual(
            expect.arrayContaining([
                'Are you sure you want to destroy this object?',
                findItem(KEY)!.name,
                'You can get another one from the wizard Traiborn.',
            ]),
        );
        await answer('No.');
        expect(self().interfaceState.widgetOpen('chatbox', DESTROY_BOX)).toBe(false);
        expect(held()).toBe(1);
        expect(onGround()).toEqual([]);
    });

    it('destroys it on Yes, with its sound, and leaves nothing on the ground', async () => {
        await carry(KEY);
        await player.click('item:0', 'Destroy');
        await time.advance(2);
        await answer('Yes.');
        expect(held()).toBe(0);
        expect(onGround()).toEqual([]);
        expect(sounds.mock.calls.map(([id]) => id)).toEqual([2381]);
        expect(self().interfaceState.widgetOpen('chatbox', DESTROY_BOX)).toBe(false);
    });

    it('destroys only the item it asked about', async () => {
        await carry(KEY, 'rs:logs');
        await player.click('item:0', 'Destroy');
        await time.advance(2);
        self().inventory.set(0, { itemId: gameId('rs:logs'), amount: 1 });
        await answer('Yes.');
        expect(held()).toBe(2);
    });

    it("knows the dwarf remains, whose id is 0: taken from the ground, given by command, and destroyed", async () => {
        const REMAINS = 'rs:dwarf_remains';
        expect(gameId(REMAINS)).toBe(0);
        expect(findItem(0)?.name).toBe('Dwarf remains');
        await carry();
        self().instance.spawnWorldItem({ itemId: 0, amount: 1 }, self().position);
        await time.advance(2);
        const lying = (await player.look(2)).groundItems.find(({ id }) => id === 0)!;
        await player.click(lying.ref, 'Take');
        await time.advance(3);
        expect(self().inventory.has(0)).toBe(true);
        expect(onGround()).toEqual([]);

        await player.say('::give dwarf_remains');
        await time.advance(2);
        expect(self().inventory.amount(0)).toBe(2);

        await player.click('item:0', 'Destroy');
        await time.advance(2);
        expect((await box()).map(({ text }) => text)).toContain('Dwarf remains');
        await answer('Yes.');
        expect(self().inventory.amount(0)).toBe(1);
        expect(self().isItemEquipped(REMAINS)).toBe(false);
        expect(self().isItemEquipped('rs:no_such_item')).toBe(false);
    });

    it('lets one toad go, or all of them, and still drops what has Drop', async () => {
        await carry('rs:bloated_toad', 'rs:bloated_toad', 'rs:bloated_toad');
        await player.click('item:0', 'Release');
        await time.advance(1);
        expect(held()).toBe(2);
        expect(scene.world.findNpcsByKey('rs:swamp_toad')).toHaveLength(1);
        await player.click('item:1', 'Release All');
        await time.advance(1);
        expect(held()).toBe(0);
        expect(said.mock.calls.map(([line]) => line)).toEqual([
            'You release the toad and see it hop off into the distance.',
            'You release the toads and see them hop off into the distance.',
        ]);
        expect(onGround()).toEqual([]);
        await time.advance(12);
        expect(scene.world.findNpcsByKey('rs:swamp_toad')).toHaveLength(0);

        await carry('rs:logs');
        await player.click('item:0', 'Drop');
        await time.advance(1);
        expect(onGround()).toEqual([gameId('rs:logs')]);
    });

    it('fits what it says about every item with Destroy in the box, for items that have it', () => {
        const destroyable = Object.keys(itemMap).filter(key => findItem(key)?.inventoryOptions?.[4] === 'Destroy');
        expect(destroyable.length).toBeGreaterThan(200);
        expect(destroyable.filter(key => replacementLines(gameId(key)).length > 2)).toEqual([]);
        const named = [...Object.keys(data.lines), ...Object.keys(data.withheld)];
        expect(named.filter(key => !destroyable.includes(key))).toEqual([]);
        expect(Object.keys(data.withheld).filter(key => replacementLines(gameId(key)).length > 0)).toEqual([]);
    });
});
