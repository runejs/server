import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The Barbarian Outpost agility course: the outpost's gate (Barcrawl), the pipe in (35), and a lap from the
 * ropeswing to the last crumbling wall, each landing and its XP, and the lap bonus.
 */
describe('the Barbarian Outpost agility course', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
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

    /**
     * Clicks an object's option, turning the camera a little at a time until the client offers it, with the world
     * ticking between: a client turning its camera for hundreds of loops while no tick comes thinks it was dropped.
     */
    const clickInView = async (ref: string, option: string): Promise<void> => {
        await player.camera('up', 80);
        for (let step = 0; step < 8; step++) {
            await time.advance(1);
            const offered = await player.menuFor(ref).then(
                menu => menu.options.includes(option),
                () => false,
            );
            if (offered) {
                await player.click(ref, option);
                return;
            }
            await player.camera('down', 15);
        }
        throw new Error(`${option} is not offered for ${ref} from any pitch tried`);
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
        await clickInView(object.ref, option);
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
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("keeps out of the outpost anyone who hasn't done the Barcrawl", async () => {
        const gate = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === 2115)!;
        await clickInView(gate.ref, 'Open');
        await time.advance(6);
        // The gate closes its tile's east edge: a player refused stands on its tile at most
        expect(self().position.x).toBeLessThanOrEqual(2545);
    });

    it('lets a barcrawler through the gate', async () => {
        const { PlayerQuest } = await import('@engine/config/quest-config');
        const barcrawl = new PlayerQuest('rs:alfred_grimhands_barcrawl');
        barcrawl.complete = true;
        self().quests.push(barcrawl);
        const gate = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === 2115)!;
        await clickInView(gate.ref, 'Open');
        for (let tick = 0; tick < 8 && !at(2546, 3570); tick++) {
            await time.advance(1);
        }
        expect(where()).toBe('2546,3570,0');
        // The gate stands swung open for a few ticks, its leaves in the way
        await time.advance(4);
    });

    it('lets nobody under 35 squeeze into the course', async () => {
        await walkTo(2552, 3562);
        const pipe = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === 2287)!;
        await clickInView(pipe.ref, 'Squeeze-through');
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
        expect(await obstacle(2282, { x: 2551, y: 3550 }, 'Swing-on', [2551, 3549])).toBeCloseTo(22);
    });

    it('walks the log over the water', async () => {
        expect(await obstacle(2294, { x: 2550, y: 3546 }, 'Walk-across', [2541, 3546])).toBeCloseTo(13.7);
    });

    it('climbs the net up to the ledge', async () => {
        expect(await obstacle(2284, { x: 2538, y: 3545 }, 'Climb-over', [2537, 3546, 1])).toBeCloseTo(8.2);
    });

    it('edges along the ledge', async () => {
        expect(await obstacle(2302, { x: 2535, y: 3547 }, 'Walk-across', [2532, 3546, 1])).toBeCloseTo(22);
    });

    it('climbs down the ladder and over the three crumbling walls, the last for the lap bonus', async () => {
        const ladder = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === 3205)!;
        await clickInView(ladder.ref, 'Climb-down');
        for (let tick = 0; tick < 8 && self().position.level !== 0; tick++) {
            await time.advance(1);
        }
        expect(self().position.level).toBe(0);
        await time.advance(2);
        await walkTo(2535, 3553);
        expect(await obstacle(1948, { x: 2536, y: 3553 }, 'Climb-over', [2537, 3553])).toBeCloseTo(13.7);
        expect(await obstacle(1948, { x: 2539, y: 3553 }, 'Climb-over', [2540, 3553])).toBeCloseTo(13.7);
        expect(await obstacle(1948, { x: 2542, y: 3553 }, 'Climb-over', [2543, 3553])).toBeCloseTo(13.7 + 46.3);
        expect(self().savedMetadata['agility:barbarian_outpost']).toBe(0);
    });
});
