import { gameId } from '@engine/config/item-keys';
import * as rng from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import * as thieving from '@plugins/skills/thieving/thieving';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { trainedTo } from './util/trained-to';

/** The Bandit Camp's pockets, and Rellekka's, which are closed to outerlanders. */
describe('the pockets of the desert and of Rellekka', () => {
    const PARKED = { x: 3222, y: 3228 };
    const BANDITS = ['rs:bandit:1926', 'rs:bandit:1931'];
    /** Pollnivneach's: the level, the XP and the coins of the bearded ones, and of the others. */
    const POLLNIVNEACH: [string, number, number, number][] = [
        ['rs:unnamed_1882', 45, 65, 40],
        ['rs:unnamed_1879', 55, 84.3, 50],
    ];
    const CITIZENS = ['rs:agnar', 'rs:freidir', 'rs:inga'];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let succeeds: jest.SpyInstance;
    let said: jest.SpyInstance;
    const people: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = () => self().inventory.items.flatMap(item => (item ? [[item.itemId, item.amount]] : []));
    const lines = () => said.mock.calls.map(([line]) => String(line));

    const pick = async (key: string, level: number, ticks = 4) => {
        const npc = people[key];
        npc.teleport(new Position(3222, 3221, 0));
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        trainedTo(self(), 'thieving', level);
        await time.advance(2);
        said.mockClear();
        const before = self().skills.thieving.exp;
        const seen = (await player.look(10)).entities.find(({ type, index }) => type === 'npc' && index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Pickpocket');
        await time.advance(ticks);
        npc.teleport(new Position(PARKED.x, PARKED.y, 0));
        return self().skills.thieving.exp - before;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 106 });
        for (const key of [...BANDITS, ...POLLNIVNEACH.map(([bandit]) => bandit), ...CITIZENS]) {
            people[key] = await scene.spawnNpc(key, PARKED, 'SOUTH', { respawn: false });
        }
        scene.placePlayer({ at: { x: 3222, y: 3219 }, skills: { thieving: 70, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
        succeeds = jest.spyOn(thieving, 'pickpocketSucceeds').mockReturnValue(true);
    }, 180_000);

    afterAll(async () => {
        said.mockRestore();
        succeeds.mockRestore();
        await scene.destroy();
    });

    it.each(BANDITS)('takes one thing from %s, at 53', async key => {
        expect(await pick(key, 52)).toBe(0);
        const things = [
            [gameId('rs:coins'), 30],
            [gameId('rs:antipoison_1'), 1],
            [gameId('rs:lockpick'), 1],
        ];
        expect(await pick(key, 53)).toBeCloseTo(79.4);
        expect(lines()).toEqual(["You attempt to pick the bandit's pocket.", "You pick the bandit's pocket."]);
        expect(held()).toHaveLength(1);
        expect(things).toContainEqual(held()[0]);
    });

    it.each(POLLNIVNEACH)("picks the pocket of Pollnivneach's %s, at %d", async (key, level, xp, coins) => {
        expect(await pick(key, level - 1)).toBe(0);
        expect(await pick(key, level)).toBeCloseTo(xp);
        expect(lines()).toEqual(["You attempt to pick the bandit's pocket.", "You pick the bandit's pocket."]);
        expect(held()).toEqual([[gameId('rs:coins'), coins]]);
    });

    it('pays five, one and one in seven', () => {
        const pocket = thieving.pocketOf(BANDITS[0])!;
        const roll = jest.spyOn(rng, 'randomBetween');
        const paid = (...rolls: number[]) => {
            for (const value of rolls) {
                roll.mockReturnValueOnce(value);
            }
            return thieving.rollOne(pocket.loot, pocket.oneOf!)?.item;
        };
        // Out of seven for the lockpick, of six for the antipoison, and the coins are the rest
        expect(paid(6)).toBe('rs:lockpick');
        expect(paid(5, 5)).toBe('rs:antipoison_1');
        expect(paid(5, 4, 0)).toBe('rs:coins');
        expect(roll.mock.calls).toEqual([
            [0, 6],
            [0, 6],
            [0, 5],
            [0, 6],
            [0, 5],
            [0, 4],
        ]);
        roll.mockRestore();
    });

    it('is hit for three when a bandit catches the hand', async () => {
        succeeds.mockReturnValue(false);
        self().skills.setLevel('hitpoints', 99);
        expect(await pick(BANDITS[0], 53, 6)).toBe(0);
        succeeds.mockReturnValue(true);
        expect(self().skills.hitpoints.level).toBe(96);
        await time.advance(10);
    });

    it.each(CITIZENS)('is kept away by %s', async key => {
        const say = jest.spyOn(people[key], 'say');
        expect(await pick(key, 99)).toBe(0);
        expect(lines()).toEqual(['They are too suspicious of you for you to get close enough to steal from them.']);
        expect(say).toHaveBeenCalledWith('You stay away from me outerlander!');
        expect(held()).toEqual([]);
        say.mockRestore();
    });
});
