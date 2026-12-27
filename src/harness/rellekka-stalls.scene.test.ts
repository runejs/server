import { findQuest } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { PlayerQuest } from '@engine/config/quest-config';
import { questMap } from '@engine/plugins/loader';
import type { Npc } from '@engine/world/actor/npc';
import type { Quest } from '@engine/world/actor/player/quest';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { standDown } from '@plugins/combat/core/turn-on';
import { stallOwnerCatchesThief } from '@plugins/skills/thieving/stall-memory';
import * as thieving from '../../data/config/thieving.json';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { trainedTo } from './util/trained-to';

/**
 * Stealing from Rellekka market's fish and fur stalls, where they stand on the map (the wikis' Fish stall and Fur stall), with
 * the fish monger and a market guard put there as the 2006 spawns will.
 */
describe("Rellekka's market stalls", () => {
    const BARE = 4276;
    const FISH = { id: 4277, x: 2638, y: 3672 };
    const FUR = { id: 4278, x: 2638, y: 3676 };
    const QUEST = 'rs:the_fremennik_trials';
    /** Parked out of the stalls' sight until a test wants them there. */
    const PARKED = new Position(2660, 3657, 0);
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let said: jest.SpyInstance;
    let monger: Npc;
    let guard: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const lines = () => said.mock.calls.map(([line]) => String(line)).filter(line => !line.includes('music track'));
    const lootOf = (id: number) => thieving.stalls.find(({ object }) => object === `rs:object/${id}`)!.loot;
    const total = () => self().inventory.items.filter(Boolean).length;

    const stand = async (x: number, y: number) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        self().teleport(new Position(x, y, 0));
        await time.advance(4);
        said.mockClear();
    };
    const stealFrom = async ({ id, x, y }: { id: number; x: number; y: number }, ticks = 5) => {
        await player.click(`object:${id}@${x},${y}`, 'Steal-from');
        await time.advance(ticks);
    };
    const standsAs = async ({ x, y }: { x: number; y: number }) =>
        (await player.look(10)).entities.filter(({ type, at }) => type === 'object' && at.x === x && at.y === y).map(({ id }) => id);
    const bring = async (npc: Npc, { x, y }: { x: number; y: number }) => {
        npc.teleport(new Position(x, y, 0));
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 97 });
        monger = await scene.spawnNpc('rs:fish_monger', { x: PARKED.x, y: PARKED.y }, 'SOUTH', { respawn: false });
        guard = await scene.spawnNpc('rs:market_guard', { x: PARKED.x, y: PARKED.y }, 'SOUTH', { respawn: false });
        scene.placePlayer({ at: { x: 2641, y: 3673 }, skills: { thieving: 34, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
    }, 180_000);

    afterAll(async () => {
        said.mockRestore();
        await scene.destroy();
    });

    it.each([
        ['fur', FUR, 35, 36, 32, 2641, 3677, 'You attempt to steal some fur from the fur stall.'],
        ['fish', FISH, 42, 42, 15, 2641, 3673, undefined],
    ] as const)(
        'takes one thing from a %s stall at its level, and leaves it bare a while',
        async (_, stall, level, xp, bare, x, y, attempt) => {
            trainedTo(self(), 'thieving', level - 1);
            await stand(x, y);
            await stealFrom(stall);
            expect(total()).toBe(0);
            expect(await standsAs(stall)).toContain(stall.id);

            trainedTo(self(), 'thieving', level);
            await stand(x, y);
            const before = self().skills.thieving.exp;
            await player.click(`object:${stall.id}@${stall.x},${stall.y}`, 'Steal-from');
            for (let tick = 0; tick < 12 && total() === 0; tick++) {
                await time.advance(1);
            }
            const taken = lootOf(stall.id).find(({ item }) => self().inventory.has(gameId(item)))!;
            expect(total()).toBe(1);
            expect(lines()).toEqual([...(attempt ? [attempt] : []), `You steal ${taken.message}.`]);
            expect(self().skills.thieving.exp - before).toBeCloseTo(xp);
            await time.advance(1);
            expect(await standsAs(stall)).toContain(BARE);
            await time.advance(bare - 3);
            expect(await standsAs(stall)).toContain(BARE);
            await time.advance(4);
            expect(await standsAs(stall)).toContain(stall.id);
        },
    );

    it('is stopped by the owner and by a market guard, who comes for the thief, and the owner remembers', async () => {
        // Well above the stall's 42: the player's own level is 34, and a level set above it wears off
        trainedTo(self(), 'thieving', 50);
        for (const watcher of [monger, guard]) {
            await bring(watcher, { x: 2642, y: 3673 });
            const cry = jest.spyOn(watcher, 'say');
            await stand(2641, 3673);
            await stealFrom(FISH);
            expect(cry).toHaveBeenCalledWith('Hey! Get your hands off there!');
            expect(total()).toBe(0);
            expect(combatStateOf(watcher).target === self()).toBe(watcher === guard);
            cry.mockRestore();
            standDown(watcher, self());
            await bring(watcher, PARKED);
        }
        // Robbed by the test before this one: the monger calls the guard by him
        await bring(monger, { x: 2642, y: 3674 });
        await bring(guard, { x: 2643, y: 3673 });
        await stand(2641, 3673);
        const cries = jest.spyOn(monger, 'say');
        const caught = stallOwnerCatchesThief(self(), monger);
        await time.advance(4);
        expect(await caught).toBe(true);
        expect(cries.mock.calls.map(([line]) => line)).toEqual(["You're the one who stole something from me!", 'Guards guards!']);
        expect(combatStateOf(guard).target).toBe(self());
        cries.mockRestore();
        standDown(guard, self());
        await bring(guard, PARKED);
        await bring(monger, PARKED);
    });

    it('is only for those who have done The Fremennik Trials, once the server has the quest', async () => {
        expect(findQuest(QUEST)).toBeNull();
        questMap[QUEST] = { id: QUEST } as Quest;
        // Out of the fight with the guard, and at the level throughout, so that only the quest can stop it
        await time.advance(12);
        try {
            trainedTo(self(), 'thieving', 50);
            await stand(2641, 3673);
            await stealFrom(FISH);
            expect(total()).toBe(0);
            expect(lines()).toEqual([
                'The fishmonger is staring at you suspiciously. You cannot steal from his stall while he distrusts you.',
            ]);
            expect(await standsAs(FISH)).toContain(FISH.id);
            self().quests.push({ questId: QUEST, progress: 'complete', complete: true } as unknown as PlayerQuest);
            await stealFrom(FISH);
            expect(total()).toBe(1);
        } finally {
            self().quests = self().quests.filter(({ questId }) => questId !== QUEST);
            delete questMap[QUEST];
        }
    });
});
