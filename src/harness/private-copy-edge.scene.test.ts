import { once } from 'events';
import type { Player } from '@engine/world/actor/player/player';
import { type Arena, openArena } from '@engine/world/arena';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { queueHit } from '@plugins/combat/core/hits';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** Wall-clock time between client steps while it reconnects, for the login server to answer. */
const RECONNECT_STEP_MS = 20;

/**
 * A private copy that ends where it was cut out: the client has nothing beyond its edge, a bridge in it holds, and whichever way the player leaves it,
 * their client has the world again.
 */
describe('a private copy that ends at its edge', () => {
    /** The bridge at Lumbridge: x 3240 to 3250, y 3225 and 3226, all of it in the copy. */
    const ON_THE_BRIDGE = new Position(3245, 3226, 0);
    const EAST_BANK = { x: 3253, y: 3226 };
    const WEST_BANK = { x: 3237, y: 3226 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const standing = (): { x: number; y: number } => ({ x: self().position.x, y: self().position.y });
    const open = async (): Promise<Arena> => {
        const arena = openArena(self(), { around: ON_THE_BRIDGE, cut: true, sealed: true });
        await time.advance(3);
        return arena;
    };
    /** How many things of the map the client has within twenty tiles, inside these bounds and beyond them. */
    const scenery = async (bounds: Area): Promise<{ inside: number; beyond: number }> => {
        const objects = (await player.look(20)).entities.filter(({ type }) => type === 'object');
        const inside = objects.filter(({ at }) => areaContains(bounds, new Position(at.x, at.y, bounds.level))).length;
        return { inside, beyond: objects.length - inside };
    };
    const expectCut = async ({ bounds }: Arena): Promise<void> => {
        const { inside, beyond } = await scenery(bounds);
        expect(inside).toBeGreaterThan(0);
        expect(beyond).toBe(0);
    };
    const expectWorld = async ({ bounds }: Arena): Promise<void> => {
        expect(self().arena).toBeNull();
        expect((await player.look(0)).self.position).toMatchObject(standing());
        expect((await scenery(bounds)).beyond).toBeGreaterThan(0);
    };
    const crosses = async (): Promise<void> => {
        for (const bank of [EAST_BANK, WEST_BANK]) {
            await player.walkTo(bank.x, bank.y);
            await time.advance(20);
            expect(standing()).toEqual(bank);
        }
    };
    /** The world's clock alone, without stepping the client: as if it were gone. */
    const tickWithoutClient = (ticks: number): Promise<void> =>
        (scene as unknown as { harness: { tickDriver: { advance(n: number): Promise<void> } } }).harness.tickDriver.advance(ticks);
    /** The connection drops, something happens meanwhile, and the client reconnects by itself: until it has, there are no bytes to wait for. */
    const dropped = async (meanwhile: () => void): Promise<void> => {
        const character = self();
        const { socket } = character;
        socket.destroy();
        await once(socket, 'close');
        meanwhile();
        await tickWithoutClient(3);
        const client = (scene as unknown as { client: { call<T>(op: string, args: object): Promise<T> } }).client;
        let inGame = false;
        for (let step = 0; step < 600 && (character.linkDead || !inGame); step++) {
            await new Promise(resolve => setTimeout(resolve, RECONNECT_STEP_MS));
            ({ inGame } = await client.call<{ inGame: boolean }>('tick', { loops: 30, awaitBytes: 0, serverTick: 0 }));
        }
        expect([character.linkDead, inGame, self() === character]).toEqual([false, true, true]);
        await time.advance(4);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 78 });
        scene.placePlayer({ at: { x: ON_THE_BRIDGE.x, y: ON_THE_BRIDGE.y } });
        ({ player, time } = await scene.begin());
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('has nothing beyond, and the world again once it closes on the same spot', async () => {
        const arena = await open();
        await expectCut(arena);
        arena.close();
        await time.advance(4);
        await expectWorld(arena);
    });

    it('has a bridge that is walked from bank to bank, as in the world', async () => {
        await crosses();
        const arena = await open();
        await crosses();
        await expectCut(arena);
        arena.close();
        await time.advance(4);
    });

    it('is left by a teleport', async () => {
        const arena = await open();
        self().teleport(new Position(3243, 3230, 0));
        await time.advance(4);
        expect(standing()).toEqual({ x: 3243, y: 3230 });
        await expectWorld(arena);
    });

    it('is left by a death', async () => {
        const arena = await open();
        queueHit(self(), { source: null, damage: 200, kind: 'hit', delay: 0 });
        await time.advance(14);
        expect(standing()).toEqual({ x: arena.returnPosition.x, y: arena.returnPosition.y });
        await expectWorld(arena);
    });

    it('is left by logging out: who comes back is in the world', async () => {
        const arena = await open();
        await scene.relog(time);
        await time.advance(3);
        await expectWorld(arena);
    });

    it('is still there for a client that reconnects to it', async () => {
        const arena = await open();
        await dropped(() => undefined);
        expect(arena.open).toBe(true);
        await expectCut(arena);
        arena.close();
        await time.advance(4);
        await expectWorld(arena);
    });

    it('is gone for a client that reconnects after it closed', async () => {
        const arena = await open();
        await dropped(() => arena.close());
        await expectWorld(arena);
    });
});
