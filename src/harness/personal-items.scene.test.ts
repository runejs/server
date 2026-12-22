import { itemSpawns } from '@engine/config/config-handler';
import { translateItemSpawnConfig } from '@engine/config/item-spawn-config';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Items spawned for each player alone (an item spawn with `instance: 'player'`; the scene puts an egg on Lumbridge's
 * chicken farm, at 3231,3301, since the world's data has none) are put down at every login, wherever the player is. A client is only told of the tiles it holds, so a player who logs in far off is told of
 * the egg when its chunk comes into range, and sees it on its own tile: never a packet for a tile the client
 * cannot place, which would draw the egg wherever the offsets wrapped to.
 */
describe('an item of the player’s own, logged in far from it', () => {
    const EGG = 1944;
    const EGG_AT = { x: 3231, y: 3301 };
    // Camelot, a long way north-west of the farm
    const LOGIN_AT = { x: 2758, y: 3490 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    let unwritable: string[] = [];
    let eggsSeenAtLogin: { x: number; y: number }[];
    let eggsSeenAtFarm: { x: number; y: number }[];

    // Everything the client has loaded around the player
    const eggs = async () =>
        (await player.look(52)).groundItems.filter(item => item.id === EGG).map(item => ({ x: item.at.x, y: item.at.y }));

    beforeAll(async () => {
        const errors = jest.spyOn(logger, 'error');
        scene = await Scene.create({ seed: 35 });
        itemSpawns.push(translateItemSpawnConfig({ item: 'rs:egg', spawn_x: EGG_AT.x, spawn_y: EGG_AT.y, instance: 'player' }));
        scene.placePlayer({ at: LOGIN_AT });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        unwritable = errors.mock.calls.map(call => String(call[0])).filter(message => message.startsWith('Error writing'));
        errors.mockRestore();
        eggsSeenAtLogin = await eggs();

        scene.world.findPlayer(scene.username)!.teleport(new Position(EGG_AT.x, EGG_AT.y - 3, 0));
        await time.advance(4);
        eggsSeenAtFarm = await eggs();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('sends the client no packet it cannot place', () => {
        expect(unwritable).toEqual([]);
    });

    it('shows no egg anywhere near the player at login', () => {
        expect(eggsSeenAtLogin).toEqual([]);
    });

    it('shows the egg on its own tile, once, when the player comes to the farm', () => {
        expect(eggsSeenAtFarm.filter(egg => egg.x === EGG_AT.x && egg.y === EGG_AT.y)).toHaveLength(1);
    });
});
