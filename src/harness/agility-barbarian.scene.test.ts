import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import * as obstacles from '@plugins/skills/agility/obstacles';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

const BARCRAWL = 'rs:alfred_grimhands_barcrawl';

/**
 * The Barbarian Outpost agility course: the outpost's gate (Barcrawl), the pipe in (35), and a lap from the
 * ropeswing to the last crumbling wall, each landing and its XP, and the lap bonus.
 */
describe('the Barbarian Outpost agility course', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let guard: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const xp = () => self().skills.agility.exp;
    const where = () => `${self().position.x},${self().position.y},${self().position.level}`;
    const at = (x: number, y: number, level = 0) => self().position.x === x && self().position.y === y && self().position.level === level;

    const walkTo = async (x: number, y: number): Promise<void> => {
        await player.walkTo(x, y);
        for (let tick = 0; tick < 25 && !at(x, y, self().position.level); tick++) {
            await time.advance(1);
        }
        // The client draws the last step a tick or two after the server has the player there
        await time.advance(2);
    };

    /** Clicks the object at this tile and waits for the player to stand at `to`; returns the XP gained. */
    const obstacle = async (objectId: number, tile: { x: number; y: number }, option: string, to: [number, number, number?]) => {
        const object = (await player.look(15)).entities.find(
            entity => entity.type === 'object' && entity.id === objectId && entity.at.x === tile.x && entity.at.y === tile.y,
        );
        if (!object) {
            throw new Error(`no object ${objectId} at ${tile.x},${tile.y} in view from ${where()}`);
        }
        const before = xp();
        await clickInView(player, time, object.ref, option);
        for (let tick = 0; tick < 25 && !at(to[0], to[1], to[2] ?? 0); tick++) {
            await time.advance(1);
        }
        expect(where()).toBe(`${to[0]},${to[1]},${to[2] ?? 0}`);
        // A glide has the player on its end tile at once; the obstacle finishes (and pays) a few ticks on
        await time.advance(6);
        return xp() - before;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 85 });
        scene.placePlayer({ at: { x: 2543, y: 3570 }, skills: { agility: 34, hitpoints: 99 } });
        guard = await scene.spawnNpc('rs:barbarian_guard:384', { x: 2544, y: 3571 });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lets out anybody who is inside', async () => {
        self().teleport(new Position(2547, 3570, 0));
        await time.advance(4);
        const gate = (await player.look(8)).entities.find(entity => entity.type === 'object' && entity.id === 2115)!;
        await clickInView(player, time, gate.ref, 'Open');
        for (let tick = 0; tick < 8 && self().position.x !== 2545; tick++) {
            await time.advance(1);
        }
        expect(where()).toBe('2545,3570,0');
        await time.advance(4);
    });

    it("keeps out anybody who hasn't done the Barcrawl, and has the guard say so, who begins it", async () => {
        self().teleport(new Position(2543, 3570, 0));
        await time.advance(4);
        const gate = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === 2115)!;
        await clickInView(player, time, gate.ref, 'Open');
        const said = await talkThrough(player, time, ['I want to come through this gate.', "Hmm, yep you've got me there."], 60);
        expect(said).toContain('Oi, whaddya want?');
        expect(said).toContain('Barbarians only.');
        // The gate closes its tile's east edge: a player refused stands on its tile at most
        expect(self().position.x).toBeLessThanOrEqual(2545);
    });

    it('opens for anybody with no guard within five tiles', async () => {
        guard.teleport(new Position(2535, 3560, 0));
        await time.advance(2);
        const gate = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === 2115)!;
        await clickInView(player, time, gate.ref, 'Open');
        for (let tick = 0; tick < 8 && self().position.x !== 2546; tick++) {
            await time.advance(1);
        }
        expect(where()).toBe('2546,3570,0');
        guard.teleport(new Position(2544, 3571, 0));
        self().teleport(new Position(2543, 3570, 0));
        await time.advance(4);
    });

    it('lets a barcrawler through the gate', async () => {
        self().getQuest(BARCRAWL).complete = true;
        const play = jest.spyOn(self().outgoingPackets, 'playSound');
        // The left leaf, open, on the tile east of the gate: the world tick it is set and the tick it is taken away
        const leafAt = { x: 2546, y: 3570 };
        const leafTicks: { open?: number; shut?: number } = {};
        const packets = self().outgoingPackets;
        const originalSet = packets.setLocationObject.bind(packets);
        const originalRemove = packets.removeLocationObject.bind(packets);
        const set = jest.spyOn(packets, 'setLocationObject').mockImplementation((object, position, offset) => {
            if (object.objectId === 1562 && position.x === leafAt.x && position.y === leafAt.y) {
                leafTicks.open ??= scene.world.currentTick;
            }
            originalSet(object, position, offset);
        });
        const removed = jest.spyOn(packets, 'removeLocationObject').mockImplementation((object, position, offset) => {
            if (leafTicks.open !== undefined && position.x === leafAt.x && position.y === leafAt.y) {
                leafTicks.shut ??= scene.world.currentTick;
            }
            originalRemove(object, position, offset);
        });
        try {
            const gate = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === 2115)!;
            await clickInView(player, time, gate.ref, 'Open');
            for (let tick = 0; tick < 12 && leafTicks.shut === undefined; tick++) {
                await time.advance(1);
            }
            expect(where()).toBe('2546,3570,0');
            // iron_door_open, the leaves open two ticks (cap1060 ticks 439-441)
            const sounds = play.mock.calls.map(([id]) => id);
            expect(sounds).toContain(71);
            expect(sounds).not.toContain(69);
            expect(leafTicks.shut! - leafTicks.open!).toBe(2);
        } finally {
            play.mockRestore();
            set.mockRestore();
            removed.mockRestore();
        }
    });

    it('lets nobody under 35 squeeze into the course', async () => {
        await walkTo(2552, 3562);
        const pipe = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === 2287)!;
        await clickInView(player, time, pipe.ref, 'Squeeze-through');
        for (let tick = 0; tick < 6 && !(await player.look(0)).interfaces.chatbox; tick++) {
            await time.advance(1);
        }
        expect(JSON.stringify(await player.interfaces())).toContain('You need an Agility level of 35 to squeeze through');
        self().interfaceState.closeAllSlots();
        self().skills.setLevel('agility', 99);
        await time.advance(2);
    });

    it('squeezes through the pipe into the course', async () => {
        expect(await obstacle(2287, { x: 2552, y: 3559 }, 'Squeeze-through', [2552, 3558])).toBeCloseTo(10);
    });

    it('swings over the pit', async () => {
        // The camera sees only a few tiles south: walk up to the rope first
        await walkTo(2551, 3555);
        const footing = jest.spyOn(obstacles, 'keepsFooting');
        expect(await obstacle(2282, { x: 2551, y: 3550 }, 'Swing-on', [2551, 3549])).toBeCloseTo(22);
        // Jagex's odds, by the OSRS wiki's chart
        expect(footing).toHaveBeenCalledWith(self(), 200, 280);
        footing.mockRestore();
    });

    it('walks the log over the water', async () => {
        const footing = jest.spyOn(obstacles, 'keepsFooting');
        expect(await obstacle(2294, { x: 2550, y: 3546 }, 'Walk-across', [2541, 3546])).toBeCloseTo(13.7);
        // Jagex's odds, by the OSRS wiki's chart
        expect(footing).toHaveBeenCalledWith(self(), 180, 260);
        footing.mockRestore();
    });

    it('climbs the net up to the ledge', async () => {
        expect(await obstacle(2284, { x: 2538, y: 3545 }, 'Climb-over', [2537, 3546, 1])).toBeCloseTo(8.2);
    });

    it('edges along the ledge', async () => {
        const footing = jest.spyOn(obstacles, 'keepsFooting');
        expect(await obstacle(2302, { x: 2535, y: 3547 }, 'Walk-across', [2532, 3546, 1])).toBeCloseTo(22);
        // Jagex's odds, by the OSRS wiki's chart
        expect(footing).toHaveBeenCalledWith(self(), 200, 280);
        footing.mockRestore();
    });

    it('climbs down the ladder and over the three crumbling walls, the last for the lap bonus', async () => {
        const ladder = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === 3205)!;
        await clickInView(player, time, ladder.ref, 'Climb-down');
        for (let tick = 0; tick < 8 && self().position.level !== 0; tick++) {
            await time.advance(1);
        }
        expect(self().position.level).toBe(0);
        await time.advance(2);
        await walkTo(2535, 3553);
        expect(await obstacle(1948, { x: 2536, y: 3553 }, 'Climb-over', [2537, 3553])).toBeCloseTo(13.7);
        expect(await obstacle(1948, { x: 2539, y: 3553 }, 'Climb-over', [2540, 3553])).toBeCloseTo(13.7);
        expect(await obstacle(1948, { x: 2542, y: 3553 }, 'Climb-over', [2543, 3553])).toBeCloseTo(13.7 + 46.2);
        expect(self().savedMetadata['agility:barbarian_outpost']).toBe(0);
    });

    it('falls off the log into the water with a splash', async () => {
        self().teleport(new Position(2551, 3546, 0));
        await time.advance(3);
        const sent = jest.spyOn(self().outgoingPackets, 'sendStationaryGraphic');
        const graphics = () => sent.mock.calls.map(([position, id, , delay]) => [position.x, position.y, id, delay]);
        const footing = jest.spyOn(obstacles, 'keepsFooting').mockReturnValue(false);
        try {
            const log = (await player.look(15)).entities.find(
                entity => entity.type === 'object' && entity.id === 2294 && entity.at.x === 2550,
            )!;
            await clickInView(player, time, log.ref, 'Walk-across');
            for (let tick = 0; tick < 20 && !graphics().length; tick++) {
                await time.advance(1);
            }
            // Lost City's spotanim_map(watersplash, a tile south of the log, height 0, delay 3)
            expect(graphics()).toEqual([[2545, 3545, 68, 3]]);
            // Out again and bitten, before anything else is asked of them
            const swims: Observation[] = [];
            for (let tick = 0; tick < 20 && self().lock.has('cutscene'); tick++) {
                swims.push(...(await time.advance(1)).observations);
            }
            expect(self().lock.has('cutscene')).toBe(false);
            // The client is told of its last tick in the next
            swims.push(...(await time.advance(1)).observations);
            expect(swims.filter(({ type }) => type === 'self.hit')).toHaveLength(1);
        } finally {
            footing.mockRestore();
            sent.mockRestore();
        }
    });

    it('falls off the ledge onto the spikes, hurt as they land', async () => {
        self().teleport(new Position(2536, 3547, 1));
        await time.advance(3);
        self().skills.setLevel('hitpoints', 99);
        const footing = jest.spyOn(obstacles, 'keepsFooting').mockReturnValue(false);
        const seen: Observation[] = [];
        try {
            const ledge = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === 2302)!;
            await clickInView(player, time, ledge.ref, 'Walk-across');
            for (let tick = 0; tick < 20 && !seen.some(({ type }) => type === 'self.hit'); tick++) {
                seen.push(...(await time.advance(1)).observations);
            }
            seen.push(...(await time.advance(2)).observations);
        } finally {
            footing.mockRestore();
        }
        const hit = seen.find(({ type }) => type === 'self.hit')!;
        expect(hit.damage).toBeGreaterThan(0);
        // As every recorded fall onto hard ground (WR-18), both as the client shows them
        const landed = seen.filter(({ type }) => type === 'self.moved').at(-1)!;
        expect(landed.to).toMatchObject({ y: self().position.y });
        expect(self().position.level).toBe(0);
        expect(hit.tick).toBe(landed.tick);
    });
});
