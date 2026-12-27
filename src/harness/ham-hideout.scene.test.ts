import { soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import * as rng from '@engine/util/rng';
import { Position } from '@engine/world/position';
import * as roll from '@engine/world/skill-util/stat-random';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { trainedTo } from './util/trained-to';

/**
 * The way into the H.A.M. hideout and out of it through the client, tick for tick as OSRS is recorded (cap1723, cap3275): the
 * locks worked at every seven ticks by themselves, the trapdoor open to the one who picked it, the way down, the ladder back up,
 * and the jail door.
 */
describe('the H.A.M. hideout', () => {
    const TRAPDOOR = 'object:5492@3166,3252';
    const ATTEMPT = 'You attempt to pick the lock on the trap door.';
    const JAIL_DOOR = 'object:5501@3183,9611';
    const DOOR_ATTEMPT = 'You attempt to pick the lock on the door.';
    const SECURE = 'This door seems very secure.';
    const NUMB = 'You fail to pick the lock - your fingers get numb from fumbling with the lock.';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let gives: jest.SpyInstance;
    let numbs: boolean;
    const spies: jest.SpyInstance[] = [];
    const events: { tick: number; what: string }[] = [];
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => [self().position.x, self().position.y, self().position.level];
    /** The ticks something happened, counted from the first attempt on either lock. */
    const when = (what: string) => {
        const start = events.find(event => event.what === ATTEMPT || event.what === DOOR_ATTEMPT)?.tick ?? 0;
        return events.filter(event => event.what === what).map(({ tick }) => tick - start);
    };
    const sound = (name: string) => `sound ${soundId(`rs:sound/${name}`)}`;

    const stand = async (x = 3166, y = 3251) => {
        self().teleport(new Position(x, y, 0));
        trainedTo(self(), 'thieving', 5);
        await time.advance(4);
        events.length = 0;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 96 });
        scene.placePlayer({ at: { x: 3166, y: 3251 }, skills: { thieving: 5 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        const note = (what: string) => void events.push({ tick: scene.world.currentTick, what });
        const { randomBetween } = jest.requireActual<typeof rng>('@engine/util/rng');
        gives = jest.spyOn(roll, 'statRandom').mockReturnValue(false);
        const { outgoingPackets } = self();
        const { chatboxMessage, playSound } = outgoingPackets;
        const animate = self().playAnimation;
        spies.push(
            jest
                .spyOn(rng, 'randomBetween')
                .mockImplementation((low, high) => (low === 1 && high === 5 ? (numbs ? 1 : 2) : randomBetween(low, high))),
            jest.spyOn(outgoingPackets, 'chatboxMessage').mockImplementation(function (this: typeof outgoingPackets, line) {
                note(line);
                chatboxMessage.call(outgoingPackets, line);
            }),
            jest.spyOn(outgoingPackets, 'playSound').mockImplementation((...args) => {
                note(`sound ${args[0]}`);
                playSound.apply(outgoingPackets, args);
            }),
            jest.spyOn(self(), 'playAnimation').mockImplementation(animation => {
                note(`seq ${typeof animation === 'number' ? animation : animation?.id}`);
                animate.call(self(), animation);
            }),
        );
    }, 180_000);

    afterAll(async () => {
        for (const spy of [gives, ...spies]) {
            spy.mockRestore();
        }
        await scene.destroy();
    });

    it('works at the lock by itself every seven ticks, numbing the fingers now and then, until it gives', async () => {
        await stand();
        numbs = false;
        const before = self().skills.thieving.exp;
        await player.click(TRAPDOOR, 'Pick-Lock');
        for (let tick = 0; tick < 12 && when(ATTEMPT).length < 2; tick++) {
            await time.advance(1);
        }
        numbs = true;
        for (let tick = 0; tick < 12 && when(ATTEMPT).length < 3; tick++) {
            await time.advance(1);
        }
        expect(self().skills.thieving.level).toBe(4);
        gives.mockReturnValue(true);
        await time.advance(10);
        gives.mockReturnValue(false);
        expect(when(ATTEMPT)).toEqual([0, 7, 14, 21]);
        expect(when('seq 537')).toEqual([1, 8, 15]);
        expect(when('seq 536')).toEqual([7, 14, 21]);
        expect(when(sound('locked'))).toEqual([0, 1, 8, 15, 21]);
        expect(when(sound('pick'))).toEqual([7, 14]);
        expect(when(NUMB)).toEqual([14]);
        expect(when('You pick the lock on the trapdoor.')).toEqual([21]);
        expect(when(sound('chest_open'))).toEqual([22]);
        // Two failures and a success
        expect(self().skills.thieving.exp - before).toBeCloseTo(4.8);
    });

    it('stands open to climb down, shuts behind, and has a ladder back up', async () => {
        events.length = 0;
        await player.click(TRAPDOOR, 'Climb-down');
        await time.advance(4);
        expect(at()).toEqual([3149, 9652, 0]);
        const [down] = when('You climb down through the trapdoor...');
        expect(when('... and enter a dimly lit cavern area.')).toEqual([down + 1]);
        expect(when(sound('trapdoor_open'))).toEqual([down]);
        await player.click('object:5493@3149,9653', 'Climb-up');
        await time.advance(4);
        expect(at()).toEqual([3165, 3251, 0]);
        const [up] = when('You climb up the ladder.');
        expect(when('seq 828')).toEqual([up]);
        expect(when("You leave the HAM Fanatics' Camp.")).toEqual([up + 1]);
        await player.click(TRAPDOOR, 'Open');
        await time.advance(5);
        expect(when('This trapdoor seems totally locked.')).toHaveLength(1);
        expect(at()[1]).toBeLessThan(3300);
    });

    it('stops when the player walks off, and rolls the better chart with a lockpick', async () => {
        await stand();
        numbs = false;
        await player.click(TRAPDOOR, 'Pick-Lock');
        await time.advance(3);
        await player.walkTo(3166, 3247);
        await time.advance(12);
        expect(when(ATTEMPT)).toEqual([0]);

        // Clicked again part-way, it starts over rather than running twice
        await stand();
        await player.click(TRAPDOOR, 'Pick-Lock');
        await time.advance(4);
        await player.click(TRAPDOOR, 'Pick-Lock');
        await time.advance(10);
        const [, again] = when(ATTEMPT);
        expect(again).toBeLessThan(7);
        expect(when('seq 536')).toEqual([again + 7]);

        for (const [items, chart] of [
            [[], [10, 250]],
            [['rs:lockpick'], [60, 254]],
        ] as const) {
            await stand();
            self().inventory.clear();
            for (const item of items) {
                self().giveItem(gameId(item));
            }
            gives.mockClear();
            await player.click(TRAPDOOR, 'Pick-Lock');
            await time.advance(9);
            expect(gives.mock.calls.map(([, low, high]) => [low, high])).toContainEqual(chart);
        }
    });

    it('lets a prisoner pick the jail door, the odds better each try, and no one pick it from outside', async () => {
        await stand(3185, 9609);
        self().inventory.clear();
        numbs = false;
        gives.mockReturnValue(false);
        gives.mockClear();
        await player.click(JAIL_DOOR, 'Open');
        await time.advance(4);
        expect(when(SECURE)).toHaveLength(1);
        expect(at()).toEqual([3183, 9610, 0]);

        const before = self().skills.thieving.exp;
        await player.click(JAIL_DOOR, 'Pick-lock');
        let onDoor = 0;
        for (let tick = 0; tick < 45 && when(DOOR_ATTEMPT).length < 6; tick++) {
            await time.advance(1);
            onDoor ||= at()[1] === 9611 ? scene.world.currentTick - 1 : 0;
        }
        expect(events.find(event => event.what === DOOR_ATTEMPT)!.tick - onDoor).toBe(1);
        expect(at()).toEqual([3183, 9611, 0]);
        gives.mockReturnValue(true);
        for (let tick = 0; tick < 10 && at()[0] !== 3182; tick++) {
            await time.advance(1);
        }
        gives.mockReturnValue(false);
        await time.advance(1);
        expect(when(DOOR_ATTEMPT)).toEqual([0, 6, 13, 20, 27, 34, 41]);
        expect(when('seq 537')).toEqual([0, 7, 14, 21, 28, 35]);
        expect(when(sound('pick'))).toEqual([6, 13, 20, 27, 34]);
        expect(when(sound('locked'))).toEqual([0, 0, 7, 14, 21, 28, 35, 41]);
        expect(when('You pick the lock on the prison door.')).toEqual([41]);
        expect(when(sound('chest_open'))).toEqual([42]);
        expect(when(sound('iron_door_open'))).toEqual([42]);
        expect(at()).toEqual([3182, 9611, 0]);
        expect(gives.mock.calls.map(([, low, high]) => [low, high])).toEqual([
            [10, 252],
            [30, 273],
            [50, 294],
            [70, 315],
            [70, 315],
            [70, 315],
        ]);
        expect(self().skills.thieving.exp - before).toBeCloseTo(6.3);

        gives.mockClear();
        await player.click(JAIL_DOOR, 'Pick-lock');
        await time.advance(10);
        expect(when(SECURE)).toHaveLength(2);
        expect(gives).not.toHaveBeenCalled();
        expect(at()).toEqual([3182, 9611, 0]);
    });
});
