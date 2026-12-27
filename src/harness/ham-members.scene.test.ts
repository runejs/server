import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import * as roll from '@engine/world/skill-util/stat-random';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { trainedTo } from './util/trained-to';

/**
 * Picking the H.A.M. members' pockets in their camp, through the client: the loot, the blows, and being thrown out after the
 * third, tick for tick as OSRS is recorded (cap1723).
 */
describe("the H.A.M. members' pockets", () => {
    const CONCUSSED = 'You feel slightly concussed from the blow.';
    const AVOIDED = 'Your agility helps you partially avoid the blow.';
    const BUNDLED = "You're beaten unconscious and bundled out of the HAM Camp.";
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let man: Npc;
    let woman: Npc;
    let succeeds: boolean;
    let avoids: boolean;
    let odds: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => [self().position.x, self().position.y];
    const inCamp = () => self().position.y > 9000;

    const watch = async (ticks: number): Promise<{ tick: number; what: unknown }[]> => {
        const seen: { tick: number; what: unknown }[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            const { observations } = await time.advance(1);
            for (const o of observations as Observation[]) {
                const what =
                    o.type === 'message.ReceiveChatboxMessage'
                        ? o.message
                        : o.type === 'self.animation'
                          ? o.id
                          : o.type === 'self.moved'
                            ? 'moved'
                            : null;
                if (what !== null && !String(what).includes('music track')) {
                    seen.push({ tick, what });
                }
            }
        }
        return seen;
    };
    const pick = async (npc: Npc, ticks = 12) => {
        await clickInView(player, time, `npc:${npc.worldIndex}`, 'Pickpocket');
        return watch(ticks);
    };
    const said = (seen: { what: unknown }[]) => seen.map(({ what }) => what).filter(what => typeof what === 'string' && what !== 'moved');

    const stand = async (thieving = 50) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        self().teleport(new Position(3165, 9634, 0));
        trainedTo(self(), 'thieving', thieving);
        self().skills.setLevel('hitpoints', 90);
        await time.advance(3);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 150 });
        man = await scene.spawnNpc('rs:h_a_m_member', { x: 3166, y: 9634 }, 'WEST', { respawn: false });
        woman = await scene.spawnNpc('rs:h_a_m_member:1715', { x: 3164, y: 9634 }, 'EAST', { respawn: false });
        scene.placePlayer({ at: { x: 3165, y: 9634 }, skills: { thieving: 50, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        // The pocket's roll, or Agility's (0 to 254)
        odds = jest.spyOn(roll, 'statRandom').mockImplementation((_level, low) => (low === 0 ? avoids : succeeds));
    }, 180_000);

    beforeEach(() => {
        succeeds = true;
        avoids = false;
    });

    afterAll(async () => {
        odds.mockRestore();
        await scene.destroy();
    });

    it('wants level 20 for a man and 15 for a woman', async () => {
        await stand(19);
        expect(said(await pick(man, 4))).toEqual([]);
        expect(JSON.stringify(await player.interfaces())).toContain("You need level 20 thieving to pick the man's pocket.");
        await stand(15);
        expect(said(await pick(woman, 4))).toContain("You pick the woman's pocket.");
    });

    it('pays one thing of theirs, with 22.5 XP from a man', async () => {
        await stand();
        const before = self().skills.get('thieving').exp;
        const seen = await pick(man, 4);
        const lines = said(seen);
        expect(lines.slice(0, 2)).toEqual(["You attempt to pick the man's pocket.", "You pick the man's pocket."]);
        expect(lines[2]).toMatch(/^You steal (an?|some) .+\.$/);
        expect(self().inventory.items.filter(Boolean)).toHaveLength(1);
        expect(self().skills.get('thieving').exp - before).toBeCloseTo(22.5);
    });

    it('throws a thief out after the third blow, on the recorded ticks', async () => {
        await stand();
        succeeds = false;
        for (let blow = 0; blow < 2; blow++) {
            const lines = said(await pick(man));
            expect(lines).toEqual(expect.arrayContaining(["You fail to pick the man's pocket.", CONCUSSED, "You've been stunned!"]));
            expect(lines).not.toContain(BUNDLED);
        }
        expect(inCamp()).toBe(true);
        const seen = await pick(man, 14);
        const tickOf = (what: unknown) => seen.find(event => event.what === what)!.tick;
        const fail = tickOf("You fail to pick the man's pocket.");
        expect([CONCUSSED, "You've been stunned!", BUNDLED, 837, 'moved'].map(what => tickOf(what) - fail)).toEqual([1, 2, 2, 4, 8]);
        expect(JSON.stringify(await player.interfaces())).toContain('You slowly wake up in an unknown place.');
        expect([
            [3185, 9609],
            [3186, 3211],
            [3148, 3216],
            [3139, 3260],
            [3164, 3238],
            [3139, 3228],
        ]).toContainEqual(at());
        // Awake, and free to go
        expect(self().lock.mayStandOn(self().position)).toBe(true);
    });

    it('counts no blow that Agility takes the edge off, and starts afresh for one who has left', async () => {
        await stand();
        succeeds = false;
        avoids = true;
        for (let blow = 0; blow < 3; blow++) {
            expect(said(await pick(woman))).toEqual(expect.arrayContaining([AVOIDED, "You've been stunned!"]));
        }
        expect(inCamp()).toBe(true);
        avoids = false;
        for (let blow = 0; blow < 2; blow++) {
            await pick(woman);
        }
        self().teleport(new Position(3222, 3218, 0));
        await time.advance(3);
        await stand();
        expect(said(await pick(woman))).not.toContain(BUNDLED);
        expect(inCamp()).toBe(true);
        expect(self().inventory.amount(gameId('rs:coins'))).toBe(0);
    });
});
