import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import * as thieving from '@plugins/skills/thieving/thieving';
import * as data from '../../data/config/thieving.json';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { trainedTo } from './util/trained-to';

/** Pockets nothing answered: people who are plain men, farmers, guards and paladins by another id, the Master Farmers, the curator. */
describe('more pockets', () => {
    const PARKED = { x: 3222, y: 3228 };
    /** One of each kind: the NPC, the level, the XP, and what a pocket holds. */
    const PLAIN: [string, number, number, string, number][] = [
        ['rs:man:1086', 1, 8, 'rs:coins', 3],
        ['rs:man:2675', 1, 8, 'rs:coins', 3],
        ['rs:cuffs', 1, 8, 'rs:coins', 3],
        ['rs:narf', 1, 8, 'rs:coins', 3],
        ['rs:rusty', 1, 8, 'rs:coins', 3],
        ['rs:jeff', 1, 8, 'rs:coins', 3],
        ['rs:hengel', 1, 8, 'rs:coins', 3],
        ['rs:anja', 1, 8, 'rs:coins', 3],
        ['rs:guard:3241', 40, 46.8, 'rs:coins', 30],
        // Upstairs in Port Sarim's jail, who are robbed as other guards (the OSRS wiki)
        ['rs:guard:2699', 40, 46.8, 'rs:coins', 30],
        ['rs:guard:2700', 40, 46.8, 'rs:coins', 30],
        ['rs:guard:2701', 40, 46.8, 'rs:coins', 30],
        ['rs:guard:2702', 40, 46.8, 'rs:coins', 30],
        ['rs:guard:2703', 40, 46.8, 'rs:coins', 30],
        ['rs:paladin:2256', 70, 151.8, 'rs:coins', 80],
    ];
    const FARMERS = ['rs:master_farmer', 'rs:master_farmer:2235', 'rs:martin_the_master_gardener'];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let succeeds: jest.SpyInstance;
    let said: jest.SpyInstance;
    const people: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = () => self().inventory.items.flatMap(item => (item ? [item] : []));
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
        scene = await Scene.create({ seed: 105 });
        for (const key of [...PLAIN.map(([npc]) => npc), 'rs:farmer:1757', 'rs:farmer:1758', ...FARMERS, 'rs:curator']) {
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

    it.each(PLAIN)('picks the pocket of %s', async (key, level, xp, item, amount) => {
        expect(await pick(key, level)).toBeCloseTo(xp);
        expect(held().find(({ itemId }) => itemId === gameId(item))?.amount).toBe(amount);
    });

    it('picks the pocket of either other farmer', async () => {
        for (const key of ['rs:farmer:1757', 'rs:farmer:1758']) {
            expect(await pick(key, 10)).toBeCloseTo(14.5);
            expect(lines()).toContain("You pick the farmer's pocket.");
        }
    });

    it('takes one kind of seed from a Master Farmer, at 38', async () => {
        const seeds = data.pickpocket.find(({ npcs }) => npcs.includes(FARMERS[0]))!.loot;
        for (const key of FARMERS) {
            expect(await pick(key, 37)).toBe(0);
            expect(await pick(key, 38)).toBeCloseTo(43);
            expect(held()).toHaveLength(1);
            const { min, max, ...seed } = seeds.find(({ item }) => gameId(item) === held()[0].itemId)!;
            const { amount } = held()[0];
            // On film, 15 November 2006: "You steal 3 potato seeds."
            expect(lines()).toEqual([
                "You attempt to pick the Master Farmer's pocket.",
                "You pick the Master Farmer's pocket.",
                `You steal ${amount} ${(seed as { message?: string }).message}${amount === 1 ? '' : 's'}.`,
            ]);
            expect(held()[0].amount).toBeGreaterThanOrEqual(min);
            expect(held()[0].amount).toBeLessThanOrEqual(max);
        }
        // Every kind is an item, and nothing grows on trees
        expect(seeds.filter(({ item }) => !findItem(item) || /tree/.test(item))).toEqual([]);
        succeeds.mockReturnValue(false);
        self().skills.setLevel('hitpoints', 99);
        await pick(FARMERS[0], 38, 6);
        succeeds.mockReturnValue(true);
        expect(self().skills.hitpoints.level).toBe(96);
        await time.advance(8);
    });

    it('finds nothing on the curator', async () => {
        expect(await pick('rs:curator', 24)).toBe(0);
        expect(lines()).toEqual([]);
        expect(await pick('rs:curator', 25)).toBe(0);
        expect(lines()).toEqual(["You attempt to pick the curator's pocket, but he doesn't have anything of note."]);
    });
});
