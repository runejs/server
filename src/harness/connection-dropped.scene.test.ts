import { type Player, holdLostPlayers } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A character that stays in the world while its client's connection is down, and is not where it was when the client is back: the client
 * has kept the map, the people and the things it knew, and is shown those that are there now.
 */
describe('a client that comes back to a character it lost', () => {
    const START = { x: 3222, y: 3218 };
    /** Falador's square, so far off that nothing of the first map is in it. */
    const FALADOR = new Position(2965, 3380, 0);
    const COINS = 995;
    const WITHIN = 12;
    /** How far off the client is shown people: fifteen tiles, and one they may have walked since. */
    const IN_VIEW = 16;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const peopleSeen = async () => {
        const { entities } = await player.look(WITHIN);
        return {
            npcs: entities.flatMap(({ type, index }) => (type === 'npc' ? [index!] : [])).sort((a, b) => a - b),
            players: entities.flatMap(({ type, name }) => (type === 'player' ? [name!.toLowerCase().replace(' ', '_')] : [])),
        };
    };
    /** Whom the server takes the client to know, all of them in the world and near: the client counts on the same list, or loses its way in it. */
    const npcsThere = (): number[] => {
        const { position, trackedNpcs } = self();
        for (const npc of trackedNpcs) {
            const { x, y, level } = npc.position;
            expect([npc.exists, level]).toEqual([true, position.level]);
            expect(Math.max(Math.abs(x - position.x), Math.abs(y - position.y))).toBeLessThanOrEqual(IN_VIEW);
        }
        return trackedNpcs.map(({ worldIndex }) => worldIndex).sort((a, b) => a - b);
    };
    const itemsSeen = async (): Promise<number[]> => (await player.look(WITHIN)).groundItems.map(({ id }) => id);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 83, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: START });
        scene.placeSecondPlayer({ at: { x: FALADOR.x + 2, y: FALADOR.y } });
        ({ player, time } = await scene.begin());
        await time.advance(3);
        holdLostPlayers('scene', { keeps: () => true });
    }, 240_000);

    afterAll(async () => {
        holdLostPlayers('scene', { keeps: () => false });
        await scene?.destroy();
    });

    it('has the map, the people and the things of where it was taken as the connection dropped', async () => {
        const before = await peopleSeen();
        expect(before.npcs.length).toBeGreaterThan(0);
        await scene.dropConnection(time, async tick => {
            self().teleport(FALADOR.copy());
            self().instance.spawnWorldItem({ itemId: COINS, amount: 5 }, new Position(FALADOR.x, FALADOR.y + 1, 0));
            await tick(4);
        });
        await time.advance(3);
        expect((await player.look(0)).self.position).toMatchObject({ x: FALADOR.x, y: FALADOR.y });
        const people = await peopleSeen();
        expect(people.npcs).toEqual(npcsThere());
        expect(people.npcs.filter(index => before.npcs.includes(index))).toEqual([]);
        expect(people.players).toContain(scene.secondUsername);
        expect(await itemsSeen()).toContain(COINS);
        // And it walks there as anywhere
        await player.walkTo(FALADOR.x, FALADOR.y + 3);
        await time.advance(5);
        expect([self().position.x, self().position.y]).toEqual([FALADOR.x, FALADOR.y + 3]);
        expect((await player.look(0)).self.position).toMatchObject({ x: FALADOR.x, y: FALADOR.y + 3 });
    }, 240_000);

    it('has who came and went meanwhile, where it stood all the time', async () => {
        const { instance, position } = self();
        await scene.dropConnection(time, async tick => {
            const gone = scene.world.npcList.find(npc => npc?.exists && npc.worldIndex === npcsThere()[0]);
            if (gone) {
                scene.world.deregisterNpc(gone);
            }
            await scene.world.spawnNpc('rs:man', new Position(position.x + 1, position.y, 0), 'SOUTH', 0, null, { respawn: false });
            instance.spawnWorldItem({ itemId: COINS, amount: 7 }, new Position(position.x + 1, position.y, 0));
            await tick(4);
        });
        await time.advance(3);
        expect((await peopleSeen()).npcs).toEqual(npcsThere());
        expect((await itemsSeen()).filter(id => id === COINS)).toHaveLength(2);
    }, 240_000);
});
