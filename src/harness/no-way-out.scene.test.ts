import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Places a player could get into and not leave on foot, each left through the client as a player would: the Grand Tree's
 * second floor, whose ladder answered nothing, and the pit under Yanille's agility dungeon, whose staircase did not.
 */
describe('places with no way out', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let said: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    /** What the chatbox said, but for the music an area unlocks. */
    const lines = () => said.mock.calls.map(([line]) => String(line)).filter(line => !line.includes('music track'));
    const at = () => [self().position.x, self().position.y, self().position.level];

    const stand = async (x: number, y: number, level: number) => {
        self().teleport(new Position(x, y, level));
        await time.advance(3);
        said.mockClear();
    };

    /** Clicks it and waits until the player is somewhere else than walking there would put them. */
    const take = async (id: number, x: number, y: number, option: string) => {
        await player.click(`object:${id}@${x},${y}`, option);
        const [, fromY, fromLevel] = at();
        for (let tick = 0; tick < 25 && at()[2] === fromLevel && Math.abs(at()[1] - fromY) < 30; tick++) {
            await time.advance(1);
        }
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 93 });
        scene.placePlayer({ at: { x: 2465, y: 3494 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
    }, 180_000);

    afterAll(async () => {
        said.mockRestore();
        await scene.destroy();
    });

    it("climbs up and down from the Grand Tree's second floor", async () => {
        await stand(2465, 3494, 2);
        await take(2884, 2466, 3495, 'Climb-down');
        expect(at()[2]).toBe(1);
        await stand(2465, 3494, 2);
        await take(2884, 2466, 3495, 'Climb-up');
        expect(at()[2]).toBe(3);
        await take(1746, 2466, 3495, 'Climb-down');
        expect(at()[2]).toBe(2);
    });

    it("leaves Yanille's pit by its staircase, and the dungeon by the next", async () => {
        await stand(2578, 9582, 0);
        await take(2316, 2578, 9584, 'Climb-up');
        expect(at()).toEqual([2567, 9524, 0]);
        expect(lines()).toEqual(['You go up the stairs...']);
        said.mockClear();
        await take(1734, 2569, 9522, 'Climb-up');
        expect(at()).toEqual([2569, 3121, 0]);
        expect(lines()).toEqual([]);
    });
});
