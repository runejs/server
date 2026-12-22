import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The Gnome Stronghold agility course, obstacle by obstacle: where each lands the player, when, with how much XP,
 * and the lap bonus the pipe pays for a lap run in order.
 */
describe('the Gnome Stronghold agility course', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const xp = () => self().skills.agility.exp;
    const at = (x: number, y: number, level: number) =>
        self().position.x === x && self().position.y === y && self().position.level === level;
    const where = () => `${self().position.x},${self().position.y},${self().position.level}`;

    /** Clicks the object with this id at this tile, then waits up to `ticks` for the player to be at `to`. */
    const obstacle = async (
        objectId: number,
        tile: { x: number; y: number },
        option: string,
        to: [number, number, number],
        ticks = 20,
    ): Promise<number> => {
        // A flat obstacle (a rope, a log) is easier to hit from above
        await player.camera('up', 45);
        const object = (await player.look(15)).entities.find(
            entity => entity.type === 'object' && entity.id === objectId && entity.at.x === tile.x && entity.at.y === tile.y,
        );
        if (!object) {
            throw new Error(`no object ${objectId} at ${tile.x},${tile.y} in view from ${where()}`);
        }
        const before = xp();
        await player.click(object.ref, option);
        for (let tick = 0; tick < ticks && !at(...to); tick++) {
            await time.advance(1);
        }
        expect(where()).toBe(to.join(','));
        // Let the obstacle finish: a glide has the player on its end tile at once, and pays a few ticks on
        await time.advance(6);
        return xp() - before;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 81 });
        scene.placePlayer({ at: { x: 2474, y: 3438 }, skills: { agility: 1 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('walks the log in the log-balance gait, a tile a tick, for 7.5 XP', async () => {
        const object = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === 2295)!;
        const before = xp();
        await player.click(object.ref, 'Walk-across');
        let balanced = false;
        for (let tick = 0; tick < 15 && !at(2474, 3429, 0); tick++) {
            await time.advance(1);
            balanced ||= self().stanceOverride?.[2] === 762;
        }
        expect(where()).toBe('2474,3429,0');
        expect(balanced).toBe(true);
        await time.advance(2);
        expect(self().stanceOverride).toBeNull();
        expect(xp() - before).toBeCloseTo(7.5);
    });

    it('climbs the net up to the first platform', async () => {
        expect(await obstacle(2285, { x: 2473, y: 3425 }, 'Climb-over', [2474, 3424, 1])).toBeCloseTo(7.5);
    });

    it('climbs the tree branch to the top platform', async () => {
        const said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
        expect(await obstacle(2313, { x: 2473, y: 3422 }, 'Climb', [2473, 3420, 2])).toBeCloseTo(5);
        // Three dots, as two videos of 2007 show it
        expect(said.mock.calls.map(([line]) => line)).toEqual(['You climb the tree...', '...To the platform above.']);
        said.mockRestore();
    });

    it('walks the tightrope east', async () => {
        expect(await obstacle(2312, { x: 2478, y: 3420 }, 'Walk-on', [2483, 3420, 2])).toBeCloseTo(7.5);
    });

    it('climbs down the tree to the ground', async () => {
        expect(await obstacle(2314, { x: 2486, y: 3419 }, 'Climb-down', [2487, 3420, 0])).toBeCloseTo(5);
    });

    it('climbs over the second net from the south', async () => {
        // Walk up to the nets first, as anyone would: from the foot of the tree they are hard to click
        await player.walkTo(2486, 3424);
        for (let tick = 0; tick < 8 && !at(2486, 3424, 0); tick++) {
            await time.advance(1);
        }
        expect(await obstacle(2286, { x: 2485, y: 3426 }, 'Climb-over', [2486, 3427, 0])).toBeCloseTo(7.5);
        expect(self().savedMetadata['agility:gnome_stronghold']).toBe(6);
    });

    it('squeezes through the pipe, for the lap bonus', async () => {
        expect(await obstacle(154, { x: 2484, y: 3431 }, 'Squeeze-through', [2484, 3437, 0], 30)).toBeCloseTo(7.5 + 39);
        expect(self().savedMetadata['agility:gnome_stronghold']).toBe(0);
    });
});

describe('the Gnome course pipe with two players at it', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 82 });
        scene.placePlayer({ at: { x: 2484, y: 3430 } });
        scene.placeSecondPlayer({ at: { x: 2485, y: 3430 } });
        const begun = await scene.begin();
        ({ player, time } = begun);
        second = begun.second!;
        await time.advanceAll(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('holds the second out until the first is through, as filmed in May 2007', async () => {
        const first = scene.world.findPlayer(scene.username)!;
        const other = scene.world.findPlayer(scene.secondUsername)!;
        const said = jest.spyOn(other.outgoingPackets, 'chatboxMessage');
        const enter = async (channel: PlayerChannel) => {
            const mouth = (await channel.look(5)).entities.find(
                e => e.type === 'object' && e.id === 154 && e.at.x === 2484 && e.at.y === 3431,
            )!;
            await channel.click(mouth.ref, 'Squeeze-through');
        };
        await enter(player);
        for (let tick = 0; tick < 8 && first.position.y !== 3433; tick++) {
            await time.advanceAll(1);
        }
        expect(first.position.y).toBe(3433);
        const entered = scene.world.currentTick;
        // Asks once the first is past the middle, still inside
        await time.advanceAll(4);
        await enter(second);
        await time.advanceAll(3);
        expect(scene.world.currentTick - entered).toBeLessThan(9);
        expect(said.mock.calls.map(([line]) => line)).toEqual(['The pipe is being used']);
        expect(other.position.y).toBe(3430);

        await time.advanceAll(4);
        await enter(second);
        for (let tick = 0; tick < 16 && other.position.y !== 3437; tick++) {
            await time.advanceAll(1);
        }
        expect(other.position.y).toBe(3437);
        said.mockRestore();
    });
});
