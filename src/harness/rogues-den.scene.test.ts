import { gameId } from '@engine/config/item-keys';
import * as rng from '@engine/util/rng';
import { Position } from '@engine/world/position';
import * as roll from '@engine/world/skill-util/stat-random';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { trainedTo } from './util/trained-to';

/**
 * The Rogues' Den through the client: down the trapdoor as recorded (OSRS cap3247), through its door to the safes and back out,
 * and the safes themselves by the OSRS wiki's Wall safe (lobby).
 */
describe("the Rogues' Den", () => {
    const TRAPDOOR = 'object:7257@2905,3537';
    const SAFE = { x: 3055, y: 4977 };
    const CRACK = `object:7236@${SAFE.x},${SAFE.y}`;
    const START = 'You start cracking the safe.';
    const TRAP = 'You slip and trigger a trap!';
    const LOOT = 'You get some loot.';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let opens: jest.SpyInstance;
    let traps = false;
    let said: { tick: number; line: string }[] = [];
    const spies: jest.SpyInstance[] = [];
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => [self().position.x, self().position.y, self().position.level];
    const lines = () => said.map(({ line }) => line).filter(line => !line.includes('music track'));
    const gap = (from: string, to: string) => said.find(({ line }) => line === to)!.tick - said.find(({ line }) => line === from)!.tick;
    const held = () => self().inventory.items.filter(Boolean).length;
    const until = async (line: string, most = 20) => {
        for (let tick = 0; tick < most && !lines().includes(line); tick++) {
            await time.advance(1);
        }
    };
    const beside = async () => {
        self().inventory.clear();
        trainedTo(self(), 'thieving', 50);
        self().skills.setLevel('hitpoints', 99);
        self().teleport(new Position(SAFE.x, SAFE.y + 1, 1));
        await time.advance(8);
        said = [];
    };
    const objectsAt = async ({ x, y }: { x: number; y: number }) =>
        (await player.look(6)).entities.filter(({ type, at: on }) => type === 'object' && on.x === x && on.y === y).map(({ id }) => id);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 99 });
        scene.placePlayer({ at: { x: 2908, y: 3538 }, skills: { thieving: 50, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        const { outgoingPackets } = self();
        const { chatboxMessage } = outgoingPackets;
        const { randomBetween } = jest.requireActual<typeof rng>('@engine/util/rng');
        opens = jest.spyOn(roll, 'statRandom').mockReturnValue(false);
        spies.push(
            jest
                .spyOn(rng, 'randomBetween')
                .mockImplementation((low, high) => (low === 1 && high === 2 ? (traps ? 1 : 2) : randomBetween(low, high))),
            jest.spyOn(outgoingPackets, 'chatboxMessage').mockImplementation(line => {
                said.push({ tick: scene.world.currentTick, line });
                chatboxMessage.call(outgoingPackets, line);
            }),
        );
    }, 180_000);

    afterAll(async () => {
        for (const spy of [opens, ...spies]) {
            spy.mockRestore();
        }
        await scene.destroy();
    });

    it('is entered by the trapdoor, walked into through its door, and left by the passage', async () => {
        await player.click(TRAPDOOR, 'Enter');
        for (let tick = 0; tick < 10 && at()[2] !== 1; tick++) {
            await time.advance(1);
        }
        expect(at()).toEqual([3061, 4985, 1]);
        expect(lines()).toEqual([]);
        await time.advance(2);
        await player.click('object:7259@3061,4984', 'Open');
        await time.advance(3);
        // The open leaf one tile south, as recorded
        expect(await objectsAt({ x: 3061, y: 4983 })).toContain(7260);
        await player.walkTo(SAFE.x, SAFE.y + 1);
        await time.advance(14);
        expect(at()).toEqual([SAFE.x, SAFE.y + 1, 1]);
        await player.walkTo(3061, 4985);
        await time.advance(14);
        await player.click('object:7258@3061,4986', 'Enter');
        await time.advance(4);
        expect(at()).toEqual([2906, 3537, 0]);
        expect(lines()).toEqual(['You walk through the passage...']);
    });

    it('works at a safe by itself until it opens, and stands it open a while', async () => {
        await beside();
        traps = false;
        opens.mockReset().mockReturnValueOnce(false).mockReturnValueOnce(false).mockReturnValue(true);
        const before = self().skills.thieving.exp;
        await player.click(CRACK, 'Crack');
        await until(LOOT);
        expect(lines()).toEqual([START, LOOT]);
        // The first try after three ticks, and two more four apart
        expect(gap(START, LOOT)).toBe(3 + 4 + 4);
        expect(opens.mock.calls.map(([, low, high]) => [low, high])).toEqual([
            [8, 160],
            [8, 160],
            [8, 160],
        ]);
        expect(held()).toBe(1);
        expect(self().skills.thieving.exp - before).toBeCloseTo(70);
        await time.advance(1);
        expect(await objectsAt(SAFE)).not.toContain(7236);
        await time.advance(6);
        expect(await objectsAt(SAFE)).toContain(7236);
    });

    it('springs a trap for two to six, and gives nothing', async () => {
        await beside();
        traps = true;
        opens.mockReset().mockReturnValue(false);
        const before = self().skills.thieving.exp;
        await player.click(CRACK, 'Crack');
        await until(TRAP);
        await time.advance(1);
        const lost = 99 - self().skills.hitpoints.level;
        expect(lost).toBeGreaterThanOrEqual(2);
        expect(lost).toBeLessThanOrEqual(6);
        await time.advance(8);
        expect(lines()).toEqual([START, TRAP]);
        expect(held()).toBe(0);
        expect(self().skills.thieving.exp).toBe(before);
        expect(await objectsAt({ x: self().position.x, y: self().position.y })).not.toContain(7227);
    });

    it('is easier with a stethoscope, and wants level 50 and room for the loot', async () => {
        await beside();
        traps = false;
        opens.mockReset().mockReturnValue(true);
        self().giveItem(gameId('rs:stethoscope'));
        await player.click(CRACK, 'Crack');
        await until(LOOT);
        expect(opens.mock.calls.map(([, low, high]) => [low, high])).toEqual([[16, 192]]);

        await beside();
        trainedTo(self(), 'thieving', 49);
        await player.click(CRACK, 'Crack');
        await time.advance(6);
        expect(lines()).toEqual(['You need to be level 50 thief to crack this safe.']);

        await beside();
        for (let slot = 0; slot < 28; slot++) {
            self().giveItem(gameId('rs:logs'));
        }
        await player.click(CRACK, 'Crack');
        await time.advance(6);
        expect(lines()).toEqual(['Not enough inventory space.']);
        expect(held()).toBe(28);
    });
});
