import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { ManualTickDriver } from './tick-driver';
import { World } from './world';

/** A player at a tile, as the player tree holds one, that records the area sounds it is sent. */
const listener = (world: World, x: number, y: number, level = 0) => {
    const heard: number[] = [];
    const player = {
        position: new Position(x, y, level),
        personalInstance: { instanceId: 'personal' },
        instance: { instanceId: 'global' },
        outgoingPackets: {
            playSoundAtPosition: (id: number) => heard.push(id),
        },
    } as unknown as Player;
    world.playerTree.push({ x, y, actor: player });
    return heard;
};

describe('a sound at a place', () => {
    it('reaches every player within its distance each way, and no farther', () => {
        const world = new World(new ManualTickDriver());
        const at = new Position(3222, 3218, 0);
        const around = (tiles: number) =>
            [
                [tiles, 0],
                [-tiles, 0],
                [0, tiles],
                [0, -tiles],
            ].map(([dx, dy]) => listener(world, at.x + dx, at.y + dy));
        const [near, edge, beyond] = [6, 12, 13].map(around);
        world.playLocationSound(at, 'global', 471, 1, 12);
        expect(near).toEqual([[471], [471], [471], [471]]);
        expect(edge).toEqual([[471], [471], [471], [471]]);
        expect(beyond).toEqual([[], [], [], []]);
    });

    it('is not heard on another floor', () => {
        const world = new World(new ManualTickDriver());
        const above = listener(world, 3222, 3218, 1);
        world.playLocationSound(new Position(3222, 3218, 0), 'global', 471);
        expect(above).toEqual([]);
    });
});
