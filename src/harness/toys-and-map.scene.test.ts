import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { crossAt } from '@plugins/items/newcomer-map.plugin';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/** Diango's toys, the zombie head and the newcomer map, through the client. */
describe('toys and the newcomer map', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let animations: jest.SpyInstance;
    let words: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    const played = () => animations.mock.calls.map(([animation]) => (typeof animation === 'number' ? animation : animation?.id));
    const use = async (item: string, option: string, ticks = 1) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        self().giveItem(gameId(item));
        await time.advance(2);
        animations.mockClear();
        words.mockClear();
        await player.click('item:0', option);
        await time.advance(ticks);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 102 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        animations = jest.spyOn(self(), 'playAnimation');
        words = jest.spyOn(self(), 'forceChat');
    }, 180_000);

    afterAll(async () => {
        animations.mockRestore();
        words.mockRestore();
        await scene.destroy();
    });

    it('rides each horsey in its own colour, with one of three cries', async () => {
        for (const [item, animation] of [
            ['rs:toy_horsey', 918],
            ['rs:toy_horsey:2522', 919],
            ['rs:toy_horsey:2524', 920],
            ['rs:toy_horsey:2526', 921],
        ] as const) {
            await use(item, 'Play-with');
            expect(played()).toEqual([animation]);
            expect(words.mock.calls[0][0]).toMatch(/^(Come-on Dobbin|Hi-ho Silver|Neaahhhyyy!)/);
        }
    });

    it('spins the plate until it falls at the feet, to tears, or is put down, to a cheer', async () => {
        const plate = gameId('rs:spinning_plate');
        await use('rs:spinning_plate', 'Spin', 30);
        const spins = played().filter(id => id === 1902).length;
        const fell = !self().inventory.has(plate);
        expect(played()).toEqual([...Array(spins).fill(1902), ...(fell ? [1906, 860] : [1904, 862])]);
        expect(spins).toBeLessThanOrEqual(11);
        const lying = (await player.look(1)).groundItems.some(({ id }) => id === plate);
        expect(lying).toBe(fell);
    });

    it('shows off the zombie head, and has it answer', async () => {
        await use('rs:zombie_head', 'Talk-At');
        expect([played(), words.mock.calls]).toEqual([[2840], [['Alas!']]]);
        await use('rs:zombie_head', 'Display');
        expect([played(), words.mock.calls]).toEqual([[2844], [['Mwuhahahaha!']]]);
        await use('rs:zombie_head', 'Question', 0);
        const said = await talkThrough(player, time, ['What is your name?']);
        expect(said).toContain('My name is Edward Cranium.');
        expect(said).toContain('Har har...');
    });

    it('opens the map with the cross on the square the reader is in', async () => {
        const config = jest.spyOn(self().outgoingPackets, 'updateClientConfig');
        await use('rs:newcomer_map', 'Read', 2);
        expect((await player.look(1)).interfaces.screen).toBe(270);
        // Lumbridge: the fifth square of the second row
        expect(config).toHaveBeenCalledWith(106, 10);
        config.mockRestore();
        expect(crossAt(new Position(46 * 64, 49 * 64, 0))).toBe(0);
        expect(crossAt(new Position(51 * 64 + 63, 54 * 64 + 63, 0))).toBe(35);
        expect(crossAt(new Position(2757, 3478, 0))).toBe(-1);
    });
});
