import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Options of people and things that wait for a quest, and that answer a player who is not on it all the same. */
describe('what waits for a quest', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let said: jest.SpyInstance;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const lines = () => said.mock.calls.map(([line]) => String(line));

    const click = async (npc: Npc, option: string) => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        said.mockClear();
        const seen = (await player.look(10)).entities.find(({ type, index }) => type === 'npc' && index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 109 });
        npcs.zealot = await scene.spawnNpc('rs:zealot', { x: 3219, y: 3220 }, 'EAST');
        npcs.captain = await scene.spawnNpc('rs:mercenary_captain', { x: 3225, y: 3220 }, 'WEST');
        npcs.cat = await scene.spawnNpc('rs:gertrude_s_cat', { x: 3219, y: 3216 }, 'EAST');
        npcs.crate = await scene.spawnNpc('rs:crate', { x: 3225, y: 3216 }, 'WEST');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 }, inventory: [gameId('rs:coins')] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
    }, 240_000);

    afterAll(async () => {
        said.mockRestore();
        await scene.destroy();
    });

    it("finds nothing worth having in the zealot's pocket", async () => {
        await click(npcs.zealot, 'Pickpocket');
        await time.advance(6);
        expect(lines()).toEqual(["I doubt he's got much of value on him."]);
    });

    it('watches the Mercenary Captain', async () => {
        await click(npcs.captain, 'Watch');
        expect(await talkThrough(player, time)).toContain(
            'You watch the Mercenary Captain for some time. He has a large metal key attached to his belt. You notice that he usually gets his men to do his dirty work.',
        );
    });

    it.each([
        ['Pick-up', false],
        ['Stroke', true],
    ])("is scratched by Gertrude's cat: %s", async (option, wants) => {
        const hiss = jest.spyOn(npcs.cat, 'say');
        const cry = jest.spyOn(self(), 'forceChat');
        self().skills.setLevel('hitpoints', 99);
        await click(npcs.cat, option);
        const drawn = await talkThrough(player, time, [], 14);
        expect(hiss).toHaveBeenCalledWith('Hisss!');
        expect(cry).toHaveBeenCalledWith('Ouch!');
        expect(self().skills.hitpoints.level).toBe(96);
        expect(drawn.includes('Perhaps the cat wants something?')).toBe(wants);
        hiss.mockRestore();
        cry.mockRestore();
    });

    it('finds nothing in a crate that mews', async () => {
        const mew = jest.spyOn(npcs.crate, 'say');
        await click(npcs.crate, 'Search');
        await time.advance(12);
        expect(lines()).toEqual(['You search the crate.', 'You find nothing.']);
        for (let tick = 0; tick < 600 && !mew.mock.calls.length; tick += 10) {
            await time.advance(10);
        }
        expect(mew).toHaveBeenCalledWith('Mew!');
        mew.mockRestore();
    });
});
