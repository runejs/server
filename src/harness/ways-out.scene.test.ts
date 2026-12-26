import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { Player } from '@engine/world/actor/player/player';
import { type PlayerSave, saveDirectory } from '@engine/world/actor/player/player-data';
import { World } from '@engine/world/world';
import { handleAdminRequest } from '@server/admin/admin-server';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { expectServerError } from './util/server-errors';

/** However a player leaves, or fails to come in, their place in the world and their name are free again. */
describe('a place in the world', () => {
    let scene: Scene;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const free = () => scene.world.playerSlotsRemaining();
    const saved = () => JSON.parse(readFileSync(join(saveDirectory(), `${scene.username}.json`), 'utf8')) as PlayerSave;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 191 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        jest.restoreAllMocks();
        await scene.destroy();
    });

    it('is free after a logout in which something fails, and the player is saved', async () => {
        const before = self();
        before.giveItem({ itemId: 995, amount: 77 });
        expectServerError(/^\S+ logs out all the same, though this failed/, /cannot be ended$/);
        before.onLogout(() => {
            throw new Error('a trade that cannot be ended');
        });
        jest.spyOn(before.walkingQueue.movementEvent, 'complete').mockImplementation(() => {
            throw new Error('a walk that cannot be ended');
        });
        await scene.relog(time);
        expect(self()).not.toBe(before);
        expect(saved().inventory.some(item => item?.itemId === 995 && item.amount === 77)).toBe(true);
        expect(free()).toBe(World.MAX_PLAYERS - 1);
    }, 120_000);

    it('is free after a kick', async () => {
        await handleAdminRequest({ op: 'kick', username: scene.username });
        expect(self()).toBeNull();
        expect(free()).toBe(World.MAX_PLAYERS);
        await time.advance(2);
        await scene.login(time);
        expect(free()).toBe(World.MAX_PLAYERS - 1);
    }, 120_000);

    it('is free after a login that fails before the player is in, or once they are', async () => {
        expectServerError(/a login that fails$/);
        const init = Player.prototype.init;
        for (const getsIn of [false, true]) {
            self().logout();
            await time.advance(2);
            const failing = jest.spyOn(Player.prototype, 'init').mockImplementationOnce(async function (this: Player) {
                if (getsIn) {
                    await init.call(this);
                }
                throw new Error('a login that fails');
            });
            // The client tries again by itself once it is cut off, and gets in only if its name and place are free
            await scene.login(time).catch(() => scene.login(time));
            expect(failing.mock.calls.length).toBeGreaterThan(1);
            failing.mockRestore();
            expect(self().inWorld).toBe(true);
            expect(free()).toBe(World.MAX_PLAYERS - 1);
        }
    }, 240_000);

    it('is not given when there is none, and the player is told so', async () => {
        self().logout();
        await time.advance(2);
        const full = jest.spyOn(scene.world, 'playerSlotsRemaining').mockReturnValue(0);
        await expect(scene.login(time)).rejects.toThrow(/full/i);
        full.mockRestore();
        await scene.login(time);
        expect(free()).toBe(World.MAX_PLAYERS - 1);
    }, 120_000);

    it('is not given where the save cannot be read: the player is told so, and nothing is written over it', async () => {
        self().logout();
        await time.advance(2);
        const file = join(saveDirectory(), `${scene.username}.json`);
        const whole = readFileSync(file, 'utf8');
        const broken = whole.slice(0, whole.length / 2);
        writeFileSync(file, broken);
        expectServerError(/^THE SAVE OF \S+ CANNOT BE READ/, /^Malformed player save data for /);
        await expect(scene.login(time)).rejects.toThrow(/profile/i);
        expect(() => new Player(null!, null!, null!, 0, scene.username, '', false)).toThrow('cannot be read');
        scene.world.saveEverybody();
        await time.advance(2);
        expect(self()).toBeNull();
        expect(readFileSync(file, 'utf8')).toBe(broken);
        // Put right by hand, it lets its player in as they were
        writeFileSync(file, whole);
        await scene.login(time);
        expect(self().inventory.amount(995)).toBe(77);
    }, 120_000);
});
