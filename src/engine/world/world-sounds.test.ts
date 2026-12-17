import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { ManualTickDriver } from './tick-driver';
import { World } from './world';

/** A player at a tile, as the player tree holds one, that records the area sounds it is sent. */
const listener = (world: World, x: number, y: number) => {
    const heard: number[] = [];
    const player = {
        position: new Position(x, y, 0),
        personalInstance: { instanceId: 'personal' },
        instance: { instanceId: 'global' },
        outgoingPackets: {
            updateReferencePosition: () => undefined,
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
        const near = listener(world, 3222 + 6, 3218);
        const edge = listener(world, 3222, 3218 - 12);
        const beyond = listener(world, 3222 + 14, 3218);
        world.playLocationSound(at, 'global', 471, 1, 12);
        expect(near).toEqual([471]);
        expect(edge).toEqual([471]);
        expect(beyond).toEqual([]);
    });
});
