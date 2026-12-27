import { gameId, soundId } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { inCombat } from '@plugins/combat/core/combat-state';
import { npcSoundsOf } from '@plugins/combat/core/sounds';
import { standDown } from '@plugins/combat/core/turn-on';
import { stallOwnerCatchesThief, stoleFromStallLately } from '@plugins/skills/thieving/stall-memory';
import * as thieving from '@plugins/skills/thieving/thieving';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { trainedTo } from './util/trained-to';

/**
 * Thieving as a player does it: a man's pocket, a pocket too hard yet, Ardougne's baker's stalls with and without a
 * guard watching, and the ten-coin chest's trap.
 */
describe('thieving', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let man: Npc;
    let woman: Npc;
    let hero: Npc;
    let guard: Npc;
    let baker: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) =>
        self()
            .inventory.items.filter(item => item?.itemId === gameId(key))
            .reduce((sum, item) => sum + (item?.amount ?? 0), 0);
    const xp = () => self().skills.thieving.exp;
    const chat = async () => (await player.look(1)).chat.map(line => line.text);
    const dialogueText = async () =>
        Object.values((await player.interfaces()).widgets)
            .flat()
            .map(widget => (widget as { text?: string }).text ?? '')
            .join(' ');

    const put = async (x: number, y: number) => {
        self().teleport(new Position(x, y, 0));
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            const seen = (await player.look(0)).self;
            if (seen.position.x === x && seen.position.y === y) {
                break;
            }
        }
        await time.advance(2);
    };

    const clickNpc = async (npc: Npc, option: string) => {
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
    };

    const clickObject = async (id: number, x: number, y: number, option: string) => {
        const seen = (await player.look(10)).entities.find(
            entity => entity.type === 'object' && entity.id === id && entity.at.x === x && entity.at.y === y,
        );
        if (!seen) {
            throw new Error(`no object ${id} at ${x},${y}`);
        }
        await clickInView(player, time, seen.ref, option);
    };

    const objectAt = async (x: number, y: number) =>
        (await player.look(10)).entities
            .filter(entity => entity.type === 'object' && entity.at.x === x && entity.at.y === y)
            .map(entity => entity.id);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 81 });
        man = await scene.spawnNpc('rs:man', { x: 3222, y: 3221 }, 'SOUTH');
        woman = await scene.spawnNpc('rs:woman', { x: 3220, y: 3221 }, 'SOUTH');
        hero = await scene.spawnNpc('rs:hero', { x: 3224, y: 3221 }, 'SOUTH');
        guard = await scene.spawnNpc('rs:guard:2', { x: 2655, y: 3313 }, 'SOUTH');
        baker = await scene.spawnNpc('rs:baker', { x: 2667, y: 3312 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3222, y: 3219 }, skills: { thieving: 13, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("picks a man's pocket for three coins, and is stunned when caught", async () => {
        const before = xp();
        let stunned = false;
        for (let attempt = 0; attempt < 12 && count('rs:coins') < 6; attempt++) {
            await clickNpc(man, 'Pickpocket');
            await time.advance(4);
            if ((await chat()).includes("You've been stunned!")) {
                stunned = true;
                await time.advance(8);
            }
        }
        expect(count('rs:coins')).toBeGreaterThanOrEqual(6);
        expect(count('rs:coins') % 3).toBe(0);
        expect(xp() - before).toBeCloseTo((count('rs:coins') / 3) * 8);
        expect(await chat()).toContain("You pick the man's pocket.");
        // Caught or not in these tries, the roll is the pocket's; a catch says so
        if (stunned) {
            expect(await chat()).toContain("You fail to pick the man's pocket.");
        }
    });

    it('lets a caught thief try the next pocket on the seventh tick, and take a step on the eighth', async () => {
        const succeeds = jest.spyOn(thieving, 'pickpocketSucceeds').mockReturnValue(false);
        const said: { tick: number; line: string }[] = [];
        const say = jest.spyOn(self(), 'sendMessage').mockImplementation(line => {
            said.push({ tick: scene.world.currentTick, line: String(line) });
            return Promise.resolve(true);
        });
        // Beside them all along, so that a pocket takes no step
        man.freeze(200);
        const caught = async (): Promise<number> => {
            said.length = 0;
            await clickNpc(man, 'Pickpocket');
            let last: Observation[] = [];
            for (let tick = 0; tick < 12 && !said.some(({ line }) => line === "You've been stunned!"); tick++) {
                last = (await time.advance(1)).observations;
            }
            // The hit comes with the line, in 267 of 267 recorded catches
            expect(last.filter(({ type }) => type === 'self.hit')).toHaveLength(1);
            return said.find(({ line }) => line === "You've been stunned!")!.tick;
        };
        try {
            const stunnedAt = await caught();
            said.length = 0;
            const { ref } = (await player.look(3)).entities.find(({ type, index }) => type === 'npc' && index === man.worldIndex)!;
            for (let tick = 0; tick < 12 && said.every(({ line }) => !line.startsWith('You attempt')); tick++) {
                // Every tick, so that none it could go on is missed
                await player.click(ref, 'Pickpocket');
                await time.advance(1);
            }
            expect(said.find(({ line }) => line.startsWith('You attempt'))!.tick - stunnedAt).toBe(7);
            await time.advance(14);

            const again = await caught();
            said.length = 0;
            const from = self().position.copy();
            let steppedAt = 0;
            const steps = self().walkingQueue.movementEvent$.subscribe(() => (steppedAt ||= scene.world.currentTick));
            for (let tick = 0; tick < 12 && !steppedAt; tick++) {
                await player.walkTo(from.x, from.y - 2);
                await time.advance(1);
            }
            steps.unsubscribe();
            expect(steppedAt - again).toBe(8);
            expect(new Set(said.map(({ line }) => line))).toEqual(new Set(["You're stunned!"]));
        } finally {
            succeeds.mockRestore();
            say.mockRestore();
            man.freeze(0);
        }
        await time.advance(4);
    });

    it.each([
        ['man', () => man],
        ['woman', () => woman],
    ] as const)('is caught by a %s to the sound of the stun alone, though they strike', async (_, victim) => {
        const statRoll = jest.spyOn(thieving, 'pickpocketSucceeds').mockReturnValue(false);
        const sounds = jest.spyOn(self().outgoingPackets, 'playSound');
        const swing = jest.spyOn(victim(), 'playAnimation');
        try {
            await clickNpc(victim(), 'Pickpocket');
            for (let tick = 0; tick < 8 && !sounds.mock.calls.some(([id]) => id === soundId('rs:sound/stunned')); tick++) {
                await time.advance(1);
            }
            await time.advance(2);
            const heard = sounds.mock.calls.map(([id]) => id);
            expect(heard.filter(id => id === soundId('rs:sound/stunned'))).toHaveLength(1);
            // human_unarmedpunch
            expect(swing).toHaveBeenCalledWith(422);
            // They have one, for a fight
            expect(npcSoundsOf(victim()).attack).toBe(soundId('rs:sound/unarmed_punch'));
            expect(heard).not.toContain(npcSoundsOf(victim()).attack);
        } finally {
            [statRoll, sounds, swing].forEach(spy => spy.mockRestore());
            // Out of the stun again, for the next
            await time.advance(9);
        }
    });

    it('holds a caught thief from the attempt to the end of the stun, and says so when they try to walk', async () => {
        const statRoll = jest.spyOn(thieving, 'pickpocketSucceeds').mockReturnValue(false);
        const { x, y } = self().position;
        const messages = jest.spyOn(self(), 'sendMessage');
        const told = () => messages.mock.calls.map(([text]) => String(text));
        try {
            await clickNpc(woman, 'Pickpocket');
            for (let tick = 0; tick < 8 && !told().includes("You attempt to pick the woman's pocket."); tick++) {
                await time.advance(1);
            }
            const from = self().position;
            // Between the attempt and being caught: the hand is in the pocket, and nothing is said of it
            await player.walkTo(x, y - 3);
            await time.advance(3);
            expect(self().position).toEqual(from);
            expect(told()).toContain("You've been stunned!");
            expect(told()).not.toContain("You're stunned!");
            // Recorded: OSRS cap3275 t10666
            await player.walkTo(x, y - 3);
            await time.advance(2);
            expect(told().slice(-1)).toEqual(["You're stunned!"]);
            expect(self().position).toEqual(from);
        } finally {
            statRoll.mockRestore();
            messages.mockRestore();
            await time.advance(10);
        }
        await player.walkTo(x, y);
        await time.advance(3);
        expect(self().position.x).toBe(x);
    });

    it('tells a caught thief who clicks away on every tick so once a tick, and lets them go by the click of the last', async () => {
        const { x, y } = self().position;
        const succeeds = jest.spyOn(thieving, 'pickpocketSucceeds').mockReturnValue(false);
        const said: { tick: number; line: string }[] = [];
        const say = jest.spyOn(self(), 'sendMessage').mockImplementation(line => {
            said.push({ tick: scene.world.currentTick, line: String(line) });
            return Promise.resolve(true);
        });
        try {
            await clickNpc(man, 'Pickpocket');
            for (let tick = 0; tick < 12 && !said.some(({ line }) => line === "You've been stunned!"); tick++) {
                await time.advance(1);
            }
            const stunnedAt = said.find(({ line }) => line === "You've been stunned!")!.tick;
            said.length = 0;
            const from = self().position.copy();
            let steppedAt = 0;
            const steps = self().walkingQueue.movementEvent$.subscribe(() => (steppedAt ||= scene.world.currentTick));
            for (let tick = 0; tick < 12 && !steppedAt; tick++) {
                await player.walkTo(from.x, from.y - 2);
                await player.walkTo(from.x, from.y - 2);
                await time.advance(1);
            }
            steps.unsubscribe();
            // Recorded: the first step on the eighth tick, by a click of that tick
            expect(steppedAt - stunnedAt).toBe(8);
            expect(said.length).toBeGreaterThanOrEqual(6);
            expect(new Set(said.map(({ line }) => line))).toEqual(new Set(["You're stunned!"]));
            expect(new Set(said.map(({ tick }) => tick)).size).toBe(said.length);
        } finally {
            succeeds.mockRestore();
            say.mockRestore();
        }
        await put(x, y);
    });

    it("will not try a hero's pocket under level 80", async () => {
        await clickNpc(hero, 'Pickpocket');
        await time.advance(3);
        expect(await dialogueText()).toContain("You need level 80 thieving to pick the hero's pocket.");
    });

    it("steals from the baker's stall, which stands bare a while", async () => {
        await put(2669, 3310);
        const before = xp();
        await clickObject(2561, 2667, 3310, 'Steal-from');
        await time.advance(4);
        expect(count('rs:cake:0') + count('rs:bread') + count('rs:chocolate_cake:2')).toBe(1);
        expect(xp() - before).toBeCloseTo(16);
        expect(await objectAt(2667, 3310)).toContain(634);
        await time.advance(10);
        expect(await objectAt(2667, 3310)).toContain(2561);
    });

    it('is stopped by a guard who sees a hand on the stall', async () => {
        await put(2669, 3310);
        // Somewhere in the market within five tiles that sees where the thief stands
        const watchPost = [
            [2671, 3310],
            [2671, 3308],
            [2669, 3307],
            [2672, 3311],
            [2670, 3313],
        ]
            .map(([x, y]) => new Position(x, y, 0))
            .find(tile => hasLineOfSight(tile, self().position));
        guard.teleport(watchPost!);
        await time.advance(10);
        const before = xp();
        await clickObject(2561, 2667, 3310, 'Steal-from');
        let said: string | null | undefined = null;
        for (let tick = 0; tick < 6 && !said; tick++) {
            await time.advance(1);
            said = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === guard.worldIndex)?.chat;
        }
        expect(said).toBe('Hey! Get your hands off there!');
        expect(xp()).toBe(before);
        // And it comes for the thief
        await time.advance(8);
        expect(inCombat(guard) || inCombat(self())).toBe(true);
        guard.teleport(new Position(2655, 3313, 0));
    });

    it("disarms the ten-coin chest's trap and takes the coins; opening it unsearched springs the trap", async () => {
        trainedTo(self(), 'thieving', 13);
        await put(2673, 3308);
        const coins = count('rs:coins');
        await clickObject(2566, 2673, 3307, 'Search for traps');
        await time.advance(13);
        expect(count('rs:coins') - coins).toBe(10);
        expect(await chat()).toEqual(expect.arrayContaining(['You disable the trap.', 'You find treasure inside!']));
        expect(await objectAt(2673, 3307)).toContain(2572);

        // Stocked again, and opened without a search: 12% of the hitpoints the player has now, and three
        await time.advance(16);
        expect(await objectAt(2673, 3307)).toContain(2566);
        await clickObject(2566, 2673, 3307, 'Open');
        const { observations } = await time.advance(6);
        expect((await chat()).slice(-4)).toContain('You have activated a trap on the chest.');
        // By the blow and what it left: a hitpoint may come back meanwhile
        const [hit] = observations.filter(({ type }) => type === 'self.hit');
        const hitpoints = Number(hit.hitpoints) + Number(hit.damage);
        expect(hit.damage).toBe(Math.floor((hitpoints * 12) / 100) + 3);
    });

    it("picks the lock of East Ardougne's south door, and goes back out through it", async () => {
        trainedTo(self(), 'thieving', 10);
        await put(2674, 3304);
        await clickObject(2551, 2674, 3304, 'Open');
        await time.advance(2);
        expect(await chat()).toContain('This door is locked.');

        await clickObject(2551, 2674, 3304, 'Pick-lock');
        await time.advance(2);
        expect(await dialogueText()).toContain('You need level 16 Thieving to pick this lock.');
        self().interfaceState.closeAllSlots();

        trainedTo(self(), 'thieving', 99);
        const before = xp();
        for (let attempt = 0; attempt < 10 && self().position.y !== 3303; attempt++) {
            await clickObject(2551, 2674, 3304, 'Pick-lock');
            await time.advance(4);
        }
        expect(self().position.y).toBe(3303);
        expect(await chat()).toContain('You manage to pick the lock.');
        expect(xp() - before).toBe(15);

        // The door shuts behind, and from this side it simply opens
        await time.advance(4);
        await clickObject(2551, 2674, 3304, 'Open');
        await time.advance(4);
        expect(self().position.y).toBe(3304);
        expect(await chat()).toContain('You go through the door.');
    });

    it("keeps Port Sarim's cells shut to whoever stands in the corridor, by the lock too", async () => {
        await put(3017, 3182);
        for (const [option, line] of [
            ['Open', 'The door seems to be fairly well locked.'],
            ['Pick-lock', 'You simply cannot find a way to pick the lock from this side.'],
        ]) {
            await clickObject(9565, 3018, 3182, option);
            await time.advance(3);
            expect(await chat()).toContain(line);
            expect(self().position.y).toBe(3182);
        }
    });

    it("lets a player of level 1 out of Port Sarim's jail with one click on its lock, for 4 XP, in the ticks recorded", async () => {
        trainedTo(self(), 'thieving', 1);
        await put(3014, 3180);
        await clickObject(9565, 3014, 3182, 'Open');
        await time.advance(3);
        expect(self().position.y).toBe(3181);
        expect(await chat()).toContain('The door seems to be fairly well locked.');

        const before = xp();
        const now = () => scene.world.currentTick;
        const said: [line: string, tick: number][] = [];
        const heard: [sound: number, tick: number][] = [];
        const { instance, outgoingPackets } = self();
        const tell = self().sendMessage.bind(self());
        const lines = jest.spyOn(self(), 'sendMessage').mockImplementation((line, ...rest) => {
            said.push([String(line), now()]);
            return tell(line, ...rest);
        });
        const play = outgoingPackets.playSound.bind(outgoingPackets);
        const sounds = jest.spyOn(outgoingPackets, 'playSound').mockImplementation((sound, ...rest) => {
            heard.push([sound, now()]);
            play(sound, ...rest);
        });
        // The open leaf 9566: the world tick it is set and the tick it is taken away
        const set = jest.spyOn(instance, 'spawnGameObject');
        const taken = jest.spyOn(instance, 'despawnGameObject');
        const leaf: { open?: number; shut?: number } = {};
        const ofLeaf = (spy: jest.SpyInstance) => spy.mock.calls.some(([object]) => object.objectId === 9566);
        const watch = scene.world.tickComplete.subscribe(() => {
            // The clock has gone on by then: what was done in this tick was done in the one before it
            leaf.open ??= ofLeaf(set) ? now() - 1 : undefined;
            leaf.shut ??= ofLeaf(taken) ? now() - 1 : undefined;
        });
        await clickObject(9565, 3014, 3182, 'Pick-lock');
        for (let tick = 0; tick < 300 && self().position.y === 3181; tick++) {
            await time.advance(1);
        }
        expect([self().position.x, self().position.y]).toEqual([3014, 3182]);
        await time.advance(4);
        watch.unsubscribe();
        [lines, sounds, set, taken].forEach(spy => spy.mockRestore());

        // OSRS 323: the line at t3644, the hand a tick later, the line again at t3655 with what comes of it, the door at t3656 (52 and 71)
        const attempts = said.filter(([line]) => line === 'You attempt to pick the lock on the door.').map(([, tick]) => tick);
        expect(attempts.length).toBeGreaterThan(1);
        expect(new Set(attempts.slice(1).map((tick, n) => tick - attempts[n]))).toEqual(new Set([11]));
        const gave = said.find(([line]) => line === 'You pick the lock on the prison door.')![1];
        expect(gave).toBe(attempts.at(-1));
        expect(heard[0]).toEqual([2402, attempts[0] + 1]);
        expect(heard.filter(([sound]) => sound === 52 || sound === 71)).toEqual([
            [52, gave + 1],
            [71, gave + 1],
        ]);
        expect([leaf.open! - gave, leaf.shut! - leaf.open!]).toEqual([1, 2]);
        // Half a point for each try that failed before it, of which there is at most a handful
        expect((xp() - before - 4) * 2).toBe(attempts.length - 2);
    });

    it("wants a lockpick for the Magic axe hut's door", async () => {
        await put(3190, 3957);
        await clickObject(2557, 3190, 3957, 'Pick-lock');
        await time.advance(2);
        expect(await chat()).toContain('You need a lockpick for this lock.');
    });
    it('is remembered by the baker, who calls the guards on the thief', async () => {
        // The baker's stall was robbed in the test before
        expect(stoleFromStallLately(self(), 'rs:baker')).toBe(true);
        expect(stoleFromStallLately(self(), 'rs:silk_merchant')).toBe(false);
        // The thief back by the baker's stall, a guard by the baker who sees them and is not already on them (the
        // guard of the test before still is)
        standDown(guard, self());
        await put(2669, 3310);
        const post = [
            [2671, 3310],
            [2671, 3308],
            [2669, 3307],
            [2670, 3313],
        ]
            .map(([x, y]) => new Position(x, y, 0))
            .find(tile => hasLineOfSight(tile, self().position) && tile.withinInteractionDistance(baker.position, 5));
        guard.teleport(post!);
        await time.advance(4);
        const said: [number, string][] = [];
        const say = jest.spyOn(baker, 'say').mockImplementation(line => {
            said.push([scene.world.currentTick, line]);
        });
        try {
            // What the baker's Talk-to and Trade ask first (rune-js-music's town talk)
            const caught = stallOwnerCatchesThief(self(), baker);
            for (let tick = 0; tick < 4 && said.length < 2; tick++) {
                await time.advance(1);
            }
            expect(await caught).toBe(true);
        } finally {
            say.mockRestore();
        }
        expect(said.map(([, line]) => line)).toEqual(["You're the one who stole something from me!", 'Guards guards!']);
        expect(said[1][0] - said[0][0]).toBe(2);
        // And the guard comes for the thief
        await time.advance(6);
        expect(inCombat(guard) || inCombat(self())).toBe(true);
        // The fight ended and the guard sent home: the next test puts it where it watches
        standDown(guard, self());
        guard.teleport(new Position(2655, 3313, 0));
        self().skills.setHitpoints(self().skills.hitpoints.levelForExp);
        await time.advance(12);
    });
});
