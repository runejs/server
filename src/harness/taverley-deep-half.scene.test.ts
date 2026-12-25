import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

type Tile = [number, number];

/**
 * The deep half of Taverley Dungeon, all of it on foot from Taverley and back up: down the ladder to the Black Knights' jail, the
 * jailer beaten for his key, Velrak's cell unlocked with it, his dusty key, the gate it opens, the blue dragons behind it, and
 * out again (Lost City 377; recorded in OSRS 3279; the gate on film, 4 July 2006).
 */
describe("Taverley Dungeon's deep half", () => {
    const [LADDER_DOWN, LADDER_UP, CELL, GATE] = [1759, 1755, 2631, 2623];
    const INVENTORY_TAB = 3;
    const TAVERLEY: Tile = [2884, 3394];
    /**
     * From the ladder to where the way forks: on to the Black Knights' base, or to the gate. In short hops, as the client takes
     * the last few tiles of the map it has loaded for walls.
     */
    const TO_THE_FORK: Tile[] = [
        [2884, 9810],
        [2884, 9822],
        [2885, 9834],
        [2887, 9843],
        [2899, 9848],
        [2911, 9848],
        [2923, 9847],
        [2934, 9835],
        [2937, 9823],
        [2937, 9811],
        [2944, 9799],
        [2951, 9788],
        [2951, 9776],
        [2939, 9777],
        [2935, 9768],
        [2934, 9756],
    ];
    const TO_THE_BASE: Tile[] = [
        [2923, 9747],
        [2912, 9739],
        [2909, 9727],
        [2907, 9715],
        [2907, 9703],
        [2907, 9699],
    ];
    /** Inside the base's front door, and so past the nearer of its two. */
    const IN_THE_HALL: Tile = [2908, 9694];
    const TO_THE_GATE: Tile[] = [
        [2922, 9759],
        [2928, 9771],
        [2932, 9782],
        [2935, 9786],
        [2933, 9798],
    ];
    const IN_THE_CORRIDOR: Tile = [2930, 9692];
    const BY_THE_GATE: Tile = [2926, 9802];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = (): Tile => [self().position.x, self().position.y];
    const has = (key: string): boolean => self().inventory.has(gameId(key));

    const objectNear = async (id: number, [x, y]: Tile): Promise<string> => {
        const found = (await player.look(20)).entities.find(
            ({ type, id: each, at: stands }) => type === 'object' && each === id && stands.x === x && stands.y === y,
        );
        if (!found) {
            throw new Error(`no object ${id} at ${x},${y} in view from ${at()}`);
        }
        return found.ref;
    };
    /** Walks there on the client's own path, or to within `tiles` of it, opening the doors in the way as a player would. */
    const walk = async (to: Tile, tiles = 0): Promise<void> => {
        const away = () => Math.max(Math.abs(at()[0] - to[0]), Math.abs(at()[1] - to[1]));
        for (let tries = 0; tries < 8 && away() > tiles; tries++) {
            const { targetReachable, blockedBy } = await player.walkTo(...to);
            for (let tick = 0, still = 0; still < 3 && tick < 90 && away() > tiles; tick++) {
                const before = at().join();
                await time.advance(1);
                still = at().join() === before ? still + 1 : 0;
            }
            if (!targetReachable && blockedBy && away() > tiles) {
                await clickInView(player, time, blockedBy.ref, 'Open').catch(() => undefined);
                await time.advance(8);
            }
            // What lives along the way hits those who pass; whether a player survives it is not what is looked at here
            self().skills.setHitpoints(99);
        }
        if (away() > tiles) {
            throw new Error(`no way to ${to}: the player stands at ${at()}`);
        }
    };
    /** Along the way, past each tile within a few of it: it is the way that counts. */
    const follow = async (tiles: Tile[]): Promise<void> => {
        for (const tile of tiles) {
            await walk(tile, 3);
        }
    };
    /** What the client is told from now on: each line and sound with its tick, and where the player stands after each. */
    const watch = async (ticks: number) => {
        const lines: string[] = [];
        const sounds: number[] = [];
        const steps: Tile[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            const { observations } = await time.advance(1);
            for (const seen of observations) {
                if (seen.type === 'message.ReceiveChatboxMessage') {
                    // A place's song, unlocked on arrival, is no line of the door's
                    const line = String(seen.message);
                    lines.push(...(line.startsWith('You have unlocked a new music track') ? [] : [line]));
                } else if (seen.type === 'message.PlaySound') {
                    sounds.push(Number(seen.soundId));
                }
            }
            if (steps.length === 0 || steps[steps.length - 1].join() !== at().join()) {
                steps.push(at());
            }
        }
        return { lines, sounds, steps };
    };
    const useOn = async (key: string, id: number, tile: Tile): Promise<void> => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const ref = await objectNear(id, tile);
        const row = (await player.menuFor(ref)).menu.find(({ option }) => option.startsWith('Use'))!;
        await player.click(ref, row.option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2623, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: { x: TAVERLEY[0], y: TAVERLEY[1] },
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it("is reached by way of the Black Knights' jail, whose cells are locked", async () => {
        await clickInView(player, time, await objectNear(LADDER_DOWN, [2884, 3397]), 'Climb-Down');
        await time.advance(8);
        expect(at()[1]).toBeGreaterThan(9700);
        await follow([...TO_THE_FORK, ...TO_THE_BASE]);
        await walk(IN_THE_HALL);
        await follow([IN_THE_CORRIDOR]);
        await clickInView(player, time, await objectNear(CELL, [2931, 9690]), 'Open');
        const { lines } = await watch(6);
        expect(lines).toEqual(['This door is locked.']);
        expect(at()[1]).toBe(9690);
    }, 600_000);

    it('has a jailer who drops the key, which lets the player in to Velrak and is kept', async () => {
        const jailer = scene.world.npcList.find(npc => npc?.key === 'rs:jailer')!;
        for (let tries = 0; tries < 20 && jailer.inWorld; tries++) {
            const seen = (await player.look(12)).entities.find(({ type, name }) => type === 'npc' && name === 'Jailer');
            if (seen) {
                await player.click(seen.ref, 'Attack').catch(() => undefined);
            }
            await time.advance(12);
            self().skills.setHitpoints(99);
        }
        const key = (await player.look(12)).groundItems.find(({ name }) => name === 'Jail key');
        expect(key).toBeDefined();
        await player.click(key!.ref, 'Take');
        await time.advance(10);
        expect(has('rs:jail_key')).toBe(true);

        await walk([2932, 9690]);
        await useOn('rs:jail_key', CELL, [2931, 9690]);
        const { lines, sounds, steps } = await watch(6);
        expect(lines).toEqual(['You unlock the door.']);
        expect(sounds).toContain(71);
        expect(steps.slice(-2)).toEqual([
            [2931, 9690],
            [2931, 9689],
        ]);
        expect(has('rs:jail_key')).toBe(true);
    }, 600_000);

    it('gets the dusty key from Velrak, and out of his cell without a key', async () => {
        const chat = new Conversation(player, time);
        const velrak = async () =>
            (await player.look(12)).entities.find(({ type, name }) => type === 'npc' && /velrak/i.test(name ?? ''))!.ref;
        await clickInView(player, time, await velrak(), 'Talk-to');
        const said = (await chat.through(['So... do you know anywhere good to explore?', 'Yes please!'])).join(' ');
        expect(said).toContain('Thank you for rescuing me!');
        expect(said).toContain('Velrak reaches somewhere mysterious and passes you a key.');
        expect(has('rs:dusty_key')).toBe(true);
        await clickInView(player, time, await velrak(), 'Talk-to');
        expect((await chat.through([])).join(' ')).toContain('Are you still here?');

        await clickInView(player, time, await objectNear(CELL, [2931, 9690]), 'Open');
        const { lines } = await watch(10);
        expect(lines).toEqual(['The door locks shut behind you.']);
        expect(at()).toEqual([2931, 9690]);
    }, 300_000);

    it('opens its gate to the dusty key alone, with the blue dragons behind it', async () => {
        await walk(IN_THE_HALL);
        await walk([2907, 9699]);
        await follow([...[...TO_THE_BASE].reverse(), ...TO_THE_GATE]);
        await walk(BY_THE_GATE);
        await clickInView(player, time, await objectNear(GATE, [2924, 9803]), 'Open');
        expect((await watch(6)).lines).toEqual(['This gate is locked.']);
        await useOn('rs:jail_key', GATE, [2924, 9803]);
        expect((await watch(6)).lines).toEqual(['Nothing interesting happens.']);
        await useOn('rs:dusty_key', GATE, [2924, 9803]);
        const { lines, steps } = await watch(8);
        expect(lines).toEqual(['You unlock the gate.']);
        expect(steps[steps.length - 1]).toEqual([2923, 9803]);
        expect(has('rs:dusty_key')).toBe(true);
        const dragons = scene.world.npcList.filter(
            npc => npc?.key === 'rs:blue_dragon' && npc.position.distanceBetween(new Position(2923, 9803, 0)) < 30,
        );
        expect(dragons.length).toBeGreaterThan(0);
    }, 600_000);

    it('lets the player out without the key, also one who logged off inside, and up to Taverley', async () => {
        self().inventory.items.forEach((_, slot) => self().inventory.remove(slot));
        await scene.relog(time);
        await time.advance(3);
        self().settings.autoRetaliateEnabled = false;
        await clickInView(player, time, await objectNear(GATE, [2924, 9803]), 'Open');
        expect((await watch(8)).lines).toEqual(['The gate locks shut behind you.']);
        expect(at()).toEqual([2924, 9803]);
        await follow([...TO_THE_GATE].reverse());
        await follow([...TO_THE_FORK].reverse());
        await walk([2884, 9798]);
        await clickInView(player, time, await objectNear(LADDER_UP, [2884, 9797]), 'Climb-up');
        await time.advance(8);
        expect(at()[1]).toBeLessThan(3500);
    }, 600_000);
});
