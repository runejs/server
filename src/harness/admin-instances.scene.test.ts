import { activeWorld } from '@engine/world';
import { handleAdminRequest } from '@server/admin/admin-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A live test's private instance, made through the admin channel: `instance_create` opens a copy of the place
 * around the tester north of Lumbridge castle and puts them in it, `teleport` with the instance moves them within it,
 * and `spawn_npc` with the instance puts a goblin there that a second player standing beside them never sees. A
 * spawn on a tree is refused, in the copy and in the shared world. `instance_close` puts the tester back where they
 * stood and takes the goblin with it.
 */
describe('a private instance for a live test', () => {
    const OWNER_AT = { x: 3226, y: 3240 };
    const SECOND_AT = { x: 3228, y: 3240 };
    const TREE = { x: 3222, y: 3243 };

    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;
    let id: string;
    let goblin: { index: number; instance: string };

    const npcIndices = async (channel: PlayerChannel): Promise<number[]> =>
        (await channel.look(12)).entities.filter(entity => entity.type === 'npc').map(entity => entity.index!);
    const playerNames = async (channel: PlayerChannel): Promise<string[]> =>
        (await channel.look(12)).entities.filter(entity => entity.type === 'player').map(entity => entity.name!.toLowerCase());
    const owner = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 61 });
        scene.placePlayer({ at: OWNER_AT });
        scene.placeSecondPlayer({ at: SECOND_AT });
        const begun = await scene.begin();
        player = begun.player;
        second = begun.second!;
        time = begun.time;
        await time.advanceAll(2);
    }, 120_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens a copy around the tester and puts them in it, out of the second player’s sight', async () => {
        const created = (await handleAdminRequest({ op: 'instance_create', username: scene.username, around: OWNER_AT })) as {
            id: string;
            owner: string;
            bounds: { x: number; y: number; w: number; h: number };
        };
        id = created.id;
        await time.advanceAll(2);

        expect(created.owner).toBe(scene.username);
        expect(created.bounds).toEqual({ x: 3216, y: 3232, w: 24, h: 24, level: 0 });
        expect(owner().instance.instanceId).toBe(id);
        expect(await playerNames(second)).not.toContain(scene.username.toLowerCase());
        expect(await handleAdminRequest({ op: 'instance_list' })).toEqual([expect.objectContaining({ id, owner: scene.username })]);
    }, 60_000);

    it('moves the tester within the copy, which stays open', async () => {
        await handleAdminRequest({ op: 'teleport', username: scene.username, at: { x: 3226, y: 3236 }, instance: id });
        await time.advanceAll(2);

        expect(`${owner().position.x},${owner().position.y}`).toBe('3226,3236');
        expect(owner().instance.instanceId).toBe(id);
        await expect(
            handleAdminRequest({ op: 'teleport', username: scene.username, at: { x: 3260, y: 3236 }, instance: id }),
        ).rejects.toThrow('outside instance');
    }, 60_000);

    it('spawns a goblin in the copy only: the tester sees it, the second player beside them does not', async () => {
        goblin = (await handleAdminRequest({ op: 'spawn_npc', npc: 'rs:goblin', at: { x: 3224, y: 3238 }, instance: id })) as {
            index: number;
            instance: string;
        };
        await time.advanceAll(3);

        expect(goblin.instance).toBe(id);
        expect(await npcIndices(player)).toContain(goblin.index);
        expect(await npcIndices(second)).not.toContain(goblin.index);
    }, 60_000);

    it('refuses to spawn on a tree, in the copy and in the shared world', async () => {
        await expect(handleAdminRequest({ op: 'spawn_npc', npc: 'rs:goblin', at: TREE, instance: id })).rejects.toThrow('cannot stand');
        await expect(handleAdminRequest({ op: 'spawn_npc', npc: 'rs:goblin', at: TREE })).rejects.toThrow('cannot stand');
    });

    it('closes: the tester is back where they stood, in sight of the second player, and the goblin is gone', async () => {
        expect(await handleAdminRequest({ op: 'instance_close', instance: id })).toEqual({ closed: id });
        await time.advanceAll(3);

        expect(owner().instance).toBe(activeWorld.globalInstance);
        expect(`${owner().position.x},${owner().position.y}`).toBe(`${OWNER_AT.x},${OWNER_AT.y}`);
        expect(await playerNames(second)).toContain(scene.username.toLowerCase());
        expect(activeWorld.npcList.some(npc => npc?.exists && npc.worldIndex === goblin.index && npc.instanceId === id)).toBe(false);
        expect(await handleAdminRequest({ op: 'instance_list' })).toEqual([]);
    }, 60_000);
});
