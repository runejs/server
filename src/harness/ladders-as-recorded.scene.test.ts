import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickObject } from './util/object-user';

type Tile = [x: number, y: number, level: number];
const REACHES = 828;

/** Ladders that OSRS records climbed another way than the most: by which movement, and to which tile. */
const LADDERS: { where: string; id: number; at: Tile; from: Tile; option: string; to: Tile }[] = [
    // 1718 t2175 and t2179
    { where: "the mill's, from its top", id: 12966, at: [3164, 3307, 2], from: [3164, 3306, 2], option: 'Climb-down', to: [3164, 3306, 1] },
    {
        where: "the mill's, from its middle",
        id: 12965,
        at: [3164, 3307, 1],
        from: [3165, 3307, 1],
        option: 'Climb-down',
        to: [3165, 3307, 0],
    },
    // 3241 t2486
    { where: "Falador Castle's", id: 11728, at: [2994, 3341, 1], from: [2993, 3341, 1], option: 'Climb-down', to: [2993, 3341, 0] },
    // 331 t10505 and t13549
    { where: "Sophanem's, up", id: 1747, at: [3283, 2755, 0], from: [3283, 2756, 0], option: 'Climb-up', to: [3283, 2754, 1] },
];

describe('ladders as they are recorded', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 828 });
        scene.placePlayer({ at: { x: 3164, y: 3306, level: 2 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(LADDERS)('$where: reaching, and to the tile', async ({ id, at, from, option, to }) => {
        const self = scene.world.findPlayer(scene.username)!;
        self.teleport(new Position(...from));
        await time.advance(3);
        await clickObject(player, time, { objectId: id, x: at[0], y: at[1] }, option);
        const { observations } = await time.advance(8);
        expect(observations.filter(({ type, id: movement }) => type === 'self.animation' && movement !== -1).map(({ id }) => id)).toEqual([
            REACHES,
        ]);
        expect([self.position.x, self.position.y, self.position.level]).toEqual(to);
    });
});
