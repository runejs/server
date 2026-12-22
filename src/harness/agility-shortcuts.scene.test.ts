import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * 2004Scape's agility shortcuts, each used once from where a player comes to it: where it lands them and what it pays.
 */
describe('agility shortcuts', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const xp = () => self().skills.agility.exp;
    const where = () => `${self().position.x},${self().position.y},${self().position.level}`;

    /** Puts the player at `from`, uses the object at `tile`, and waits for them at `to`; returns the XP it paid. */
    const shortcut = async (
        from: [number, number, number?],
        objectId: number,
        tile: [number, number],
        option: string,
        to: [number, number, number?],
    ): Promise<number> => {
        self().teleport(new Position(from[0], from[1], from[2] ?? 0));
        await time.advance(3);
        const object = (await player.look(15)).entities.find(
            entity => entity.type === 'object' && entity.id === objectId && entity.at.x === tile[0] && entity.at.y === tile[1],
        );
        if (!object) {
            throw new Error(`no object ${objectId} at ${tile.join(',')} in view from ${where()}`);
        }
        const before = xp();
        await clickInView(player, time, object.ref, option);
        const landing = `${to[0]},${to[1]},${to[2] ?? 0}`;
        for (let tick = 0; tick < 25 && where() !== landing; tick++) {
            await time.advance(1);
        }
        expect(where()).toBe(landing);
        await time.advance(6);
        return xp() - before;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 87 });
        scene.placePlayer({ at: { x: 2934, y: 3355 }, skills: { agility: 99, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("climbs Falador's crumbling wall either way", async () => {
        expect(await shortcut([2934, 3355], 11844, [2935, 3355], 'Climb-over', [2936, 3355])).toBeCloseTo(0.5);
        expect(await shortcut([2936, 3355], 11844, [2935, 3355], 'Climb-over', [2934, 3355])).toBeCloseTo(0.5);
        // Without a word, as OSRS records the crossing
        expect((await player.look(0)).chat.map(line => line.text)).not.toContain('You climb over the wall.');
    });

    it('climbs over a stile and steps on', async () => {
        expect(await shortcut([2637, 3350], 993, [2638, 3350], 'Climb-over', [2640, 3350])).toBe(0);
    });

    it('climbs the rocks out of Yanille', async () => {
        expect(await shortcut([2561, 3107], 2298, [2561, 3108], 'Climb-up', [2561, 3111])).toBeCloseTo(25);
    });

    it('walks the log over the river at the Coal Trucks', async () => {
        expect(await shortcut([2597, 3477], 2296, [2599, 3477], 'Walk-across', [2603, 3477])).toBeCloseTo(8.5);
    });

    it('swings to Moss Giant Island', async () => {
        // The 435 client draws no rope here (only the tree it hangs from), so no mouse finds it reliably: the click is
        // the one its packet would make, straight into the object interaction
        self().teleport(new Position(2707, 3209, 0));
        await time.advance(3);
        const { activeWorld } = await import('@engine/world');
        const { findObject } = await import('@engine/config/config-handler');
        const rope = new Position(2705, 3209, 0);
        const { object } = activeWorld.findObjectAtLocation(self(), 2322, rope);
        const before = xp();
        self().actionPipeline.call('object_interaction', self(), object, findObject(2322), rope, 'swing-on', true);
        for (let tick = 0; tick < 15 && where() !== '2704,3209,0'; tick++) {
            await time.advance(1);
        }
        expect(where()).toBe('2704,3209,0');
        await time.advance(6);
        expect(xp() - before).toBeCloseTo(3);
    });

    it("swings across Edgeville dungeon's monkey bars", async () => {
        expect(await shortcut([3120, 9962], 2320, [3119, 9964], 'Swing across', [3120, 9969])).toBeCloseTo(20);
    });

    it('jumps onto a stepping stone east of Shilo Village', async () => {
        expect(await shortcut([2925, 2951], 2333, [2925, 2950], 'Cross', [2925, 2950])).toBeCloseTo(3);
    });

    it('splashes into the river on a fall from the stones (watersplash, as Lost City has it)', async () => {
        // At the stones' level a fall comes about one time in three; jumped until one does
        self().skills.setLevel('agility', 30);
        let splashed: boolean | undefined;
        for (let attempt = 0; attempt < 20 && splashed === undefined; attempt++) {
            self().skills.setLevel('hitpoints', 99);
            self().teleport(new Position(2925, 2951, 0));
            await time.advance(3);
            const stone = (await player.look(8)).entities.find(
                e => e.type === 'object' && e.id === 2333 && e.at.x === 2925 && e.at.y === 2950,
            );
            await clickInView(player, time, stone!.ref, 'Cross');
            const graphics: number[] = [];
            let fell = false;
            for (let tick = 0; tick < 16; tick++) {
                for (const o of (await time.advance(1)).observations) {
                    if (o.type === 'message.CreateStationaryGFX') {
                        graphics.push((o as { id?: number }).id ?? -1);
                    }
                    if (o.type === 'message.ReceiveChatboxMessage' && (o as { message?: string }).message === 'You slip and fall...') {
                        fell = true;
                    }
                }
            }
            if (fell) {
                splashed = graphics.includes(68);
            }
        }
        self().skills.setLevel('agility', 99);
        expect(splashed).toBe(true);
    });

    it("squeezes through the Yanille dungeon's pipe", async () => {
        expect(await shortcut([2579, 9506], 2290, [2576, 9506], 'Squeeze-through', [2572, 9506])).toBe(0);
    });

    it("edges along the Yanille dungeon's ledge", async () => {
        expect(await shortcut([2580, 9512], 2303, [2580, 9513], 'Walk-across', [2580, 9520])).toBeCloseTo(22);
    });

    it("crawls through Falador's underwall tunnel and the Varrock-Edgeville one", async () => {
        expect(await shortcut([2948, 3308], 9309, [2948, 3310], 'Climb-into', [2948, 3313])).toBe(0);
        expect(await shortcut([3187, 3493], 9311, [3189, 3493], 'Climb-into', [3193, 3493])).toBe(0);
    });

    it("climbs the Yanille dungeon's rubble up and down", async () => {
        expect(await shortcut([2617, 9572], 2317, [2616, 9572], 'Climb-up', [2615, 9506])).toBeCloseTo(6);
        expect(await shortcut([2615, 9505], 2318, [2615, 9504], 'Climb-down', [2616, 9571])).toBe(0);
    });
});
