import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { leadsTo } from './util/leads-to';

/**
 * Rocks that lie on the floor and are climbed: the client holds them to be in the way, and so must the server, or a route it plans
 * itself (to someone a player talks to, to a thing they use) walks them over without the climb.
 */
type Tile = [x: number, y: number];
const ACROSS: [string, Tile, Tile][] = [
    ["Death Plateau's", [2880, 3593], [2880, 3596]],
    ["Trollheim's", [2858, 3627], [2861, 3627]],
];

describe('rocks on the floor that are climbed', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 113 });
        scene.placePlayer({ at: { x: 2880, y: 3592 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(ACROSS)('%s are in the way', async (_, [fromX, fromY], [toX, toY]) => {
        self().teleport(new Position(fromX, fromY, 0));
        await time.advance(4);
        expect(leadsTo(self().instance, [fromX, fromY], [toX, toY])).toBe(false);
    });

    it('are not walked over to someone on the far side', async () => {
        const [, [x, y], [farX, farY]] = ACROSS[0];
        const beyond = await scene.world.spawnNpc('rs:man', new Position(farX, farY, 0), 'SOUTH', 0, null, { respawn: false });
        self().teleport(new Position(x, y, 0));
        await time.advance(4);
        self().interact({ target: { kind: 'actor', actor: beyond }, run: () => undefined });
        await time.advance(8);
        // As near as they can get, on their own side
        const stopped: Tile = [self().position.x, self().position.y];
        expect(leadsTo(self().instance, [x, y], stopped)).toBe(true);
        expect(leadsTo(self().instance, stopped, [farX, farY])).toBe(false);
        expect((await player.look(1)).chat.map(line => line.text)).toContain("I can't reach that!");
        scene.world.deregisterNpc(beyond);
    });

    it('leave the ground beside them to be walked', () => {
        expect(leadsTo(self().instance, [2880, 3593], [2876, 3593])).toBe(true);
    });
});
