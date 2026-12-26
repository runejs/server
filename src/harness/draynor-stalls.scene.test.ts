import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { standDown } from '@plugins/combat/core/turn-on';
import * as thieving from '../../data/config/thieving.json';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { trainedTo } from './util/trained-to';

/**
 * Stealing from Draynor market's wine stall and seed stalls, where they stand on the map (the OSRS wiki's Market stall (wine)
 * and Seed Stall), with Fortunato, Olivia and a market guard put there as the 2006 spawns will.
 */
describe("Draynor's market stalls", () => {
    const WINE = { id: 14011, bare: 14012, x: 3083, y: 3251 };
    const SEEDS = { id: 7053, bare: 634, x: 3075, y: 3249 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let said: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    const lines = () => said.mock.calls.map(([line]) => String(line)).filter(line => !line.includes('music track'));
    const lootOf = (stall: string) => thieving.stalls.find(each => each.stall === stall)!.loot;
    const total = () => self().inventory.items.filter(Boolean).length;

    const stand = async (x: number, y: number) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        self().teleport(new Position(x, y, 0));
        await time.advance(4);
        said.mockClear();
    };
    const stealFrom = async ({ id, x, y }: { id: number; x: number; y: number }, option: string, ticks = 5) => {
        await player.click(`object:${id}@${x},${y}`, option);
        await time.advance(ticks);
    };
    const standsAs = async ({ x, y }: { x: number; y: number }) =>
        (await player.look(10)).entities.filter(({ type, at }) => type === 'object' && at.x === x && at.y === y).map(({ id }) => id);
    /** Parked out of the stalls' sight until a test wants them there. */
    const PARKED = new Position(3092, 3249, 0);
    const people: Record<string, Npc> = {};
    const bring = async (npc: Npc, x: number, y: number) => {
        npc.teleport(new Position(x, y, 0));
        await time.advance(2);
    };
    const heard = (npc: Npc) => jest.spyOn(npc, 'say');

    beforeAll(async () => {
        scene = await Scene.create({ seed: 95 });
        for (const key of ['rs:fortunato', 'rs:olivia', 'rs:market_guard:2236']) {
            people[key] = await scene.spawnNpc(key, { x: PARKED.x, y: PARKED.y }, 'SOUTH', { respawn: false });
        }
        scene.placePlayer({ at: { x: 3082, y: 3249 }, skills: { thieving: 21, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
    }, 180_000);

    afterAll(async () => {
        said.mockRestore();
        await scene.destroy();
    });

    it.each([
        ['wine stall', WINE, 'Steal-From', 22, 27, 16, 3082, 3249],
        ["seed merchant's stall", SEEDS, 'Steal from', 27, 10, 15, 3077, 3248],
    ] as const)(
        'takes one thing from the %s at its level, and leaves it bare a while',
        async (name, stall, option, level, xp, bare, x, y) => {
            trainedTo(self(), 'thieving', level - 1);
            await stand(x, y);
            await stealFrom(stall, option);
            expect(total()).toBe(0);
            expect(await standsAs(stall)).toContain(stall.id);

            trainedTo(self(), 'thieving', level);
            await stand(x, y);
            const before = self().skills.thieving.exp;
            await player.click(`object:${stall.id}@${stall.x},${stall.y}`, option);
            for (let tick = 0; tick < 12 && total() === 0; tick++) {
                await time.advance(1);
            }
            const taken = lootOf(name).find(({ item }) => self().inventory.has(gameId(item)))!;
            expect(total()).toBe(1);
            // The seed stall's attempt is on film (12 November 2006); the wine stall's is not known
            const attempt = stall === SEEDS ? ["You attempt to steal some seeds from the seed merchant's stall."] : [];
            expect(lines()).toEqual([...attempt, `You steal ${taken.message}.`]);
            expect(self().skills.thieving.exp - before).toBeCloseTo(xp);
            await time.advance(1);
            expect(await standsAs(stall)).toContain(stall.bare);
            await time.advance(bare - 3);
            expect(await standsAs(stall)).toContain(stall.bare);
            await time.advance(4);
            expect(await standsAs(stall)).toContain(stall.id);
        },
    );

    it('is stopped by an owner who sees it, and by a market guard, who comes for the thief', async () => {
        const fortunato = people['rs:fortunato'];
        await bring(fortunato, 3085, 3249);
        const cry = heard(fortunato);
        await stand(3082, 3249);
        await stealFrom(WINE, 'Steal-From');
        expect(cry).toHaveBeenCalledWith('Hey! Get your hands off there!');
        expect(total()).toBe(0);
        cry.mockRestore();
        await bring(fortunato, PARKED.x, PARKED.y);

        const guard = people['rs:market_guard:2236'];
        await bring(guard, 3078, 3248);
        const shout = heard(guard);
        await stand(3077, 3248);
        await stealFrom(SEEDS, 'Steal from');
        expect(shout).toHaveBeenCalledWith('Hey! Get your hands off there!');
        expect(combatStateOf(guard).target).toBe(self());
        expect(total()).toBe(0);
        shout.mockRestore();
        standDown(guard, self());
        await bring(guard, PARKED.x, PARKED.y);
    });

    it.each([
        ['Olivia', 'rs:olivia', 'Trade', "You're the one who stole something from me!"],
        ['Olivia', 'rs:olivia', 'Talk-to', "You're the one who stole something from me!"],
        ['Fortunato', 'rs:fortunato', 'Trade', "You're the thief who stole from me!"],
        ['Fortunato', 'rs:fortunato', 'Talk-to', "You're the thief who stole from me!"],
    ])('is remembered by %s, who calls the guards (%s, %s)', async (_, key, option, line) => {
        const owner = people[key];
        await bring(owner, 3078, 3246);
        const cries = heard(owner);
        await stand(3079, 3246);
        const seen = (await player.look(10)).entities.find(({ type, index }) => type === 'npc' && index === owner.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
        await time.advance(5);
        expect(cries.mock.calls.map(([said]) => said)).toEqual([line, 'Guards guards!']);
        const { screen, chatbox, dialogue } = (await player.look(1)).interfaces;
        expect([screen, chatbox, dialogue]).toEqual([null, null, null]);
        cries.mockRestore();
        await bring(owner, PARKED.x, PARKED.y);
    });
});
