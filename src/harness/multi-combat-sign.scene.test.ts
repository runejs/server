import { OutboundPacketHandler } from '@engine/net/outbound-packet-handler';
import { openArena } from '@engine/world/arena';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** The crossed swords, in multi-way areas only. The client draws them for as long as the server last said so. */
describe('the multi-combat sign', () => {
    /** The western edge of the multi-way part of the Wilderness, north of Varrock. */
    const SINGLE = { x: 3135, y: 3530 };
    const MULTI = { x: 3136, y: 3530 };
    const LUMBRIDGE = { x: 3222, y: 3218 };
    /** Barbarian Village: multi-way too, and no Wilderness. */
    const VILLAGE = { x: 3082, y: 3420 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let told: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;

    /** What the client has been told since last asked. */
    const news = (): boolean[] => {
        const signs = told.mock.calls.map(([shown]) => shown as boolean);
        told.mockClear();
        return signs;
    };
    const teleport = async ({ x, y }: { x: number; y: number }): Promise<void> => {
        self().teleport(new Position(x, y, 0));
        await time.advance(3);
    };
    const walk = async ({ x, y }: { x: number; y: number }): Promise<void> => {
        await player.walkTo(x, y);
        await time.advance(12);
        expect([self().position.x, self().position.y]).toEqual([x, y]);
    };

    beforeAll(async () => {
        told = jest.spyOn(OutboundPacketHandler.prototype, 'showMultiCombatSign');
        scene = await Scene.create({ seed: 171 });
        scene.placePlayer({ at: SINGLE });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        told.mockRestore();
        await scene.destroy();
    });

    it('comes and goes at the edge, told once each way', async () => {
        expect(news()).toEqual([]);
        await walk(MULTI);
        expect(news()).toEqual([true]);
        await walk({ x: MULTI.x + 9, y: MULTI.y });
        expect(news()).toEqual([]);
        await walk(SINGLE);
        expect(news()).toEqual([false]);
    });

    it('follows a teleport, in the Wilderness or not', async () => {
        await teleport(VILLAGE);
        expect(news()).toEqual([true]);
        await teleport(MULTI);
        expect(news()).toEqual([]);
        await teleport(LUMBRIDGE);
        expect(news()).toEqual([false]);
    });

    it('is told again to a client that logs in there, and not to one that does elsewhere', async () => {
        await teleport(MULTI);
        news();
        await scene.relog(time);
        expect(news()).toEqual([true]);
        await teleport(LUMBRIDGE);
        news();
        await scene.relog(time);
        expect(news()).toEqual([]);
    }, 120_000);

    it('is as it was on leaving a private arena', async () => {
        await teleport(SINGLE);
        const arena = openArena(self(), { around: new Position(MULTI.x, MULTI.y, 0) });
        self().teleport(new Position(MULTI.x, MULTI.y, 0), true, true);
        await time.advance(2);
        expect(news()).toEqual([true]);
        arena.close();
        await time.advance(3);
        expect(news()).toEqual([false]);
    });
});
