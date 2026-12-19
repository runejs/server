import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The Wilderness agility course: the level gates, a lap from the ridge to the rocks with each obstacle's landing and
 * XP and the lap bonus, and the ridge back out. The world's random rolls are seeded, so the footing rolls repeat.
 */
describe('the Wilderness agility course', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const xp = () => self().skills.agility.exp;
    const where = () => `${self().position.x},${self().position.y},${self().position.level}`;
    const at = (x: number, y: number) => self().position.x === x && self().position.y === y;

    /** Clicks the object at this tile and waits up to `ticks` for the player to stand at `to`; returns the XP gained. */
    const obstacle = async (
        objectId: number,
        tile: { x: number; y: number },
        option: string,
        to: [number, number],
        ticks = 25,
        approach?: [number, number],
    ) => {
        if (approach) {
            // Walk up to an obstacle far from the last one, as anyone would, so that it is on screen
            await player.walkTo(...approach);
            for (let tick = 0; tick < 20 && !at(...approach); tick++) {
                await time.advance(1);
            }
            // The client draws the last step a tick or two after the server has the player there
            await time.advance(2);
        }
        const object = (await player.look(15)).entities.find(
            entity => entity.type === 'object' && entity.id === objectId && entity.at.x === tile.x && entity.at.y === tile.y,
        );
        if (!object) {
            throw new Error(`no object ${objectId} at ${tile.x},${tile.y} in view from ${where()}`);
        }
        const before = xp();
        await clickInView(object.ref, option);
        for (let tick = 0; tick < ticks && !at(...to); tick++) {
            await time.advance(1);
        }
        expect(where()).toBe(`${to[0]},${to[1]},0`);
        // A glide has the player on its end tile at once; the obstacle finishes (and pays) a few ticks on
        await time.advance(6);
        return xp() - before;
    };

    /**
     * Clicks an object's option, turning the camera a little at a time until the client offers it: a rope hanging
     * high or a log lying flat is only clickable from some angles, as a player finds.
     */
    const clickInView = async (ref: string, option: string): Promise<void> => {
        const offered = () =>
            player.menuFor(ref).then(
                menu => menu.options.includes(option),
                () => false,
            );
        // From a high pitch down, a little at a time, with the world ticking between: a client turning its camera
        // for hundreds of loops while no tick comes thinks its connection has dropped
        await player.camera('up', 80);
        for (let step = 0; step < 8; step++) {
            await time.advance(1);
            if (await offered()) {
                await player.click(ref, option);
                return;
            }
            await player.camera('down', 15);
        }
        throw new Error(`${option} is not offered for ${ref} from any pitch tried`);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 83 });
        scene.placePlayer({ at: { x: 2998, y: 3915 }, skills: { agility: 51, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('keeps a player under 52 out of the ridge', async () => {
        const door = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === 2309)!;
        await player.click(door.ref, 'Open');
        for (let tick = 0; tick < 6 && !(await player.look(0)).interfaces.chatbox; tick++) {
            await time.advance(1);
        }
        expect(JSON.stringify(await player.interfaces())).toContain('You need an Agility level of 52 to attempt balancing on the');
        expect(self().position.y).toBeLessThan(3917);
        self().interfaceState.closeAllSlots();
        self().skills.setLevel('agility', 99);
        await time.advance(2);
    });

    it('balances over the ridge into the course', async () => {
        expect(await obstacle(2309, { x: 2998, y: 3917 }, 'Open', [2998, 3931], 30)).toBeCloseTo(15);
    });

    it('squeezes through the pipe', async () => {
        expect(await obstacle(2288, { x: 3004, y: 3938 }, 'Squeeze-through', [3004, 3950], 25, [3003, 3935])).toBeCloseTo(12.5);
    });

    it('swings over the pit', async () => {
        // From the tile straight south of the rope, where it hangs in view
        expect(await obstacle(2283, { x: 3005, y: 3952 }, 'Swing-on', [3005, 3958], 25, [3005, 3951])).toBeCloseTo(20);
    });

    it('jumps the stepping stones west', async () => {
        expect(await obstacle(2311, { x: 3001, y: 3960 }, 'Cross', [2996, 3960])).toBeCloseTo(20);
    });

    it('walks the log over the spikes', async () => {
        expect(await obstacle(2297, { x: 3001, y: 3945 }, 'Walk-across', [2994, 3945], 25, [3002, 3948])).toBeCloseTo(20);
    });

    it('climbs the rocks to the top, for the lap bonus', async () => {
        expect(await obstacle(2328, { x: 2994, y: 3936 }, 'Climb', [2994, 3933], 25, [2994, 3939])).toBeCloseTo(498.9);
        expect(self().savedMetadata['agility:wilderness']).toBe(0);
    });

    it('balances back out over the ridge through the gates', async () => {
        expect(await obstacle(2307, { x: 2998, y: 3931 }, 'Open', [2998, 3916], 30)).toBeCloseTo(15);
    });
});
