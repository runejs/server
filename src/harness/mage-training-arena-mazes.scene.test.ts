import { once } from 'node:events';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldItem } from '@engine/world/items/world-item';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { MAZES, type Maze } from '@plugins/minigames/mage-training-arena/mazes';
import { keptOf } from '@plugins/minigames/mage-training-arena/points';
import { ENTRANCE } from '@plugins/minigames/mage-training-arena/rooms';
import { bringToMaze, observe } from '@plugins/minigames/mage-training-arena/theatre';
import { PNG } from 'pngjs';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/**
 * Each of the Telekinetic Theatre's mazes as a map to itself (OSRS recording 1757, where all six are a copy of the one level a maze is on): from above one
 * sees it, and not the floors that lie over it; whoever else is in the theatre is not there; and one comes out of it whatever ends it.
 */
describe("the Telekinetic Theatre's private mazes", () => {
    const STATUE = 'rs:guardian_statue';
    const PORTAL = { x: 3363, y: 3315 };
    const BY_PORTAL = { x: 3363, y: 3312 };
    /** The world as the client draws it, in the middle of which the camera has the maze. */
    const MIDDLE = { x: 180, y: 90, w: 160, h: 160 };
    const RECONNECT_STEP_MS = 20;
    const pictures = mkdtempSync(join(tmpdir(), 'mazes-'));
    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const other = (): Player => scene.world.findPlayer(scene.secondUsername)!;
    const mazeOf = (who: Player): Maze => MAZES[keptOf(who).lastMaze!];
    const standsAt = ({ position: { x, y, level } }: Player): number[] => [x, y, level];
    const statueOf = (who: Player): WorldItem => {
        const { statue, level } = mazeOf(who);
        return who.instance
            .getTileModifications(new Position(statue[0], statue[1], level))
            .mods.worldItems.find(({ itemId }) => itemId === gameId(STATUE))!;
    };
    /** Has a player taken from maze to maze until they are in this one. */
    const bringTo = (who: Player, index: number): void => {
        do {
            bringToMaze(who);
        } while (keptOf(who).lastMaze !== index);
    };
    const enters = async (): Promise<void> => {
        await q.goTo(BY_PORTAL);
        await q.clicks(10778, PORTAL, 'Enter');
        await q.until(() => q.me().position.y > 9000);
        await time.advance(2);
    };
    /** How much of the middle of the picture is black, of a hundred. */
    const black = async (name: string): Promise<number> => {
        const { data, width } = PNG.sync.read(readFileSync(await player.screenshot(join(pictures, `${name}.png`))));
        let dark = 0;
        for (let y = MIDDLE.y; y < MIDDLE.y + MIDDLE.h; y++) {
            for (let x = MIDDLE.x; x < MIDDLE.x + MIDDLE.w; x++) {
                const pixel = (y * width + x) * 4;
                dark += data[pixel] + data[pixel + 1] + data[pixel + 2] < 12 ? 1 : 0;
            }
        }
        return Math.round((100 * dark) / (MIDDLE.w * MIDDLE.h));
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1757, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BY_PORTAL, skills: { magic: 40, hitpoints: 50 } });
        scene.placeSecondPlayer({ at: { x: BY_PORTAL.x + 1, y: BY_PORTAL.y }, skills: { magic: 40 } });
        const begun = await scene.begin();
        ({ player, time } = begun);
        second = begun.second!;
        q = quester(scene, player, time);
        q.give({ 'rs:progress_hat': 1, 'rs:dragonstone': 1, 'rs:coins': 1_000 });
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('shows each of the ten from above, with nothing over it', async () => {
        await enters();
        const seen: Record<number, number> = {};
        for (let index = 0; index < MAZES.length; index++) {
            bringTo(q.me(), index);
            await time.advance(3);
            const { arrive, level } = MAZES[index];
            expect(standsAt(q.me())).toEqual([...arrive, level]);
            expect((await player.look(25)).groundItems.map(({ id }) => id)).toContain(gameId(STATUE));
            void observe(q.me(), statueOf(q.me()));
            await time.advance(20);
            seen[index + 1] = await black(`maze-${index + 1}`);
            void observe(q.me(), statueOf(q.me()));
            await time.advance(2);
            expect(q.me().camera.active).toBe(false);
        }
        console.log(`Of a hundred, black in the middle of each maze's picture: ${JSON.stringify(seen)}`);
        expect(Object.entries(seen).filter(([, share]) => share > 40)).toEqual([]);
    }, 900_000);

    it('has each to themselves, two at once in the same one', async () => {
        other().inventory.add({ itemId: gameId('rs:progress_hat'), amount: 1 });
        bringTo(q.me(), 1);
        bringTo(other(), 1);
        await time.advance(4);
        expect(standsAt(other())).toEqual(standsAt(q.me()));
        expect(other().instance).not.toBe(q.me().instance);
        expect(statueOf(other())).not.toBe(statueOf(q.me()));
        for (const channel of [player, second]) {
            const { entities, groundItems } = await channel.look(25);
            expect(entities.filter(({ type }) => type === 'player')).toEqual([]);
            expect(groundItems.filter(({ id }) => id === gameId(STATUE))).toHaveLength(1);
        }
        // The one goes, and the other's stands
        const statue = statueOf(q.me());
        other().teleport(ENTRANCE.copy());
        await time.advance(3);
        expect(other().instance).toBe(scene.world.globalInstance);
        expect([statue.removed ?? false, statueOf(q.me()) === statue]).toEqual([false, true]);
    }, 300_000);

    it('keeps one in their maze whose line breaks, and has them there when it is back', async () => {
        const me = q.me();
        const [stood, statue] = [standsAt(me), statueOf(me)];
        const { socket } = me;
        socket.destroy();
        await once(socket, 'close');
        expect(me.linkDead).toBe(true);
        // The client is stepped by the clock on the wall until it has its new line: there are no bytes to wait for
        const { client } = scene as unknown as { client: { call<T>(op: string, args: object): Promise<T> } };
        let inGame = false;
        for (let step = 0; step < 600 && (me.linkDead || !inGame); step++) {
            await new Promise(resolve => setTimeout(resolve, RECONNECT_STEP_MS));
            ({ inGame } = await client.call<{ inGame: boolean }>('tick', { loops: 30, awaitBytes: 0, serverTick: 0 }));
        }
        await time.advance(3);
        expect([q.me() === me, me.linkDead, standsAt(me)]).toEqual([true, false, stood]);
        expect(statue.removed ?? false).toBe(false);
        expect((await player.look(25)).groundItems.map(({ id }) => id)).toContain(gameId(STATUE));
        void observe(me, statue);
        await time.advance(20);
        expect(await black('after-the-line')).toBeLessThanOrEqual(40);
        void observe(me, statue);
        await time.advance(2);
    }, 300_000);

    it('has one who logs out as they die there at the entrance, with all they had', async () => {
        const statue = statueOf(q.me());
        q.me().skills.setHitpoints(0);
        await scene.relog(time);
        await time.advance(8);
        expect(standsAt(q.me())).toEqual([ENTRANCE.x, ENTRANCE.y, ENTRANCE.level]);
        expect(q.me().skills.get('hitpoints').level).toBe(50);
        expect(['rs:progress_hat', 'rs:dragonstone', 'rs:coins'].map(q.held)).toEqual([1, 1, 1_000]);
        expect([statue.removed, keptOf(q.me()).inMaze]).toEqual([true, undefined]);
    }, 300_000);

    it('has one who dies there at the entrance, with all they had', async () => {
        await enters();
        const statue = statueOf(q.me());
        dealDamage(q.me(), { damage: 50, atOnce: true });
        await q.until(() => q.me().position.y < 9000, 30);
        await time.advance(2);
        expect(standsAt(q.me())).toEqual([ENTRANCE.x, ENTRANCE.y, ENTRANCE.level]);
        expect(q.me().instance).toBe(scene.world.globalInstance);
        expect(['rs:progress_hat', 'rs:dragonstone', 'rs:coins'].map(q.held)).toEqual([1, 1, 1_000]);
        expect([statue.removed, keptOf(q.me()).inMaze]).toEqual([true, undefined]);
    }, 300_000);
});
