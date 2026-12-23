import { gameId } from '@engine/config/item-keys';
import * as rng from '@engine/util/rng';
import { Position } from '@engine/world/position';
import * as respawn from '@engine/world/skill-util/respawn';
import { die } from '@plugins/combat/core/death';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { lightFire } from '@plugins/skills/firemaking/light-fire';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { fillPack } from './util/full-pack';

const POTATO = 312;
const CABBAGE = 1161;

/**
 * How long what a script puts in the world stands there, tick by tick as the client draws it: the tick it is put there in is
 * one of the script's (Lost City), so 100 ticks are seen as 99. OSRS records the fire, its ashes, the drops, the chest and the potato.
 */
describe('how long what a script puts in the world stands there', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const put = async (x: number, y: number) => {
        self().teleport(new Position(x, y, 0));
        await time.advance(4);
    };
    const objectsAt = async (x: number, y: number) =>
        (await player.look(6)).entities.filter(({ type, at }) => type === 'object' && at.x === x && at.y === y).map(({ id }) => id);
    const lies = async (key: string) => (await player.look(6)).groundItems.some(({ id }) => id === gameId(key));
    /** The ticks for which something is seen, from the first it is seen in; it must come within sixteen. */
    const seenFor = async (seen: () => Promise<boolean>, most: number): Promise<number> => {
        for (let waited = 0; waited < 16 && !(await seen()); waited++) {
            await time.advance(1);
        }
        let ticks = 0;
        for (; ticks < most && (await seen()); ticks++) {
            await time.advance(1);
        }
        return ticks;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 23 });
        scene.spawnObject({ id: POTATO, at: { x: 3225, y: 3214 } });
        scene.spawnObject({ id: CABBAGE, at: { x: 3225, y: 3215 } });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { thieving: 13, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('a fire lit for 100 burns 99, and its ashes come the tick after it is gone, for 49', async () => {
        const least = jest.spyOn(rng, 'randomBetween').mockImplementation(low => low);
        lightFire(self(), new Position(3223, 3219, 0));
        least.mockRestore();
        const burning = async () => (await objectsAt(3223, 3219)).includes(2732);
        expect(await seenFor(burning, 130)).toBe(99);
        expect(await lies('rs:ashes')).toBe(false);
        await time.advance(1);
        expect(await seenFor(() => lies('rs:ashes'), 130)).toBe(49);
    }, 120_000);

    it("a monster's bones lie 199, a thing dropped by hand 299", async () => {
        await put(3222, 3214);
        const cow = await scene.world.spawnNpc('rs:cow', new Position(3224, 3214, 0), 'WEST', 0, null, { respawn: false });
        await time.advance(1);
        void die(cow, self());
        await time.advance(1);
        expect(await seenFor(() => lies('rs:bones'), 330)).toBe(199);

        self().inventory.clear();
        self().giveItem('rs:logs');
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', 'Drop');
        expect(await seenFor(() => lies('rs:logs'), 330)).toBe(299);
    }, 240_000);

    it('what a full pack has no room for lies 199, under the player', async () => {
        fillPack(self(), {});
        giveOrDrop(self(), { itemId: gameId('rs:beer'), amount: 1 });
        expect(await seenFor(() => lies('rs:beer'), 330)).toBe(199);
        self().inventory.clear();
    }, 120_000);

    it('a potato is gone 49 ticks on a quiet world and 24 on a full one, a cabbage 69 on both', async () => {
        const online = jest.spyOn(respawn, 'playersOnline');
        const goneFor = async (id: number, y: number) => {
            await put(3223, y);
            await clickInView(player, time, `object:${id}@3225,${y}`, 'Pick');
            return seenFor(async () => !(await objectsAt(3225, y)).includes(id), 90);
        };
        try {
            online.mockReturnValue(1);
            expect([await goneFor(POTATO, 3214), await goneFor(CABBAGE, 3215)]).toEqual([49, 69]);
            online.mockReturnValue(2000);
            expect([await goneFor(POTATO, 3214), await goneFor(CABBAGE, 3215)]).toEqual([24, 69]);
        } finally {
            online.mockRestore();
        }
    }, 240_000);

    it("a looted chest stands open for three ticks, then empty for one fewer than its script's fifteen", async () => {
        await put(2673, 3308);
        const chest = (await player.look(6)).entities.find(({ type, id }) => type === 'object' && id === 2566)!;
        await clickInView(player, time, chest.ref, 'Search for traps');
        // The open chest has no name, and the client lists only what has one: it draws nothing by name there meanwhile
        const there = () => objectsAt(2673, 3307);
        expect(await seenFor(async () => (await there()).length === 0, 20)).toBe(3);
        expect(await seenFor(async () => (await there()).includes(2572), 40)).toBe(14);
    }, 120_000);
});
