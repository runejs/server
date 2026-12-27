import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { Glide } from '@plugins/skills/agility/obstacles';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView, clickThin } from './util/click-in-view';
import { trainedTo } from './util/trained-to';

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

    it('clambers over it as recorded: two ticks after walking up, heard at once and paid for three ticks on', async () => {
        self().teleport(new Position(2939, 3355, 0));
        await time.advance(3);
        const wall = (await player.look(8)).entities.find(({ type, id }) => type === 'object' && id === 11844)!;
        const glides = jest.spyOn(self(), 'exactMove');
        await clickInView(player, time, wall.ref, 'Climb-over');
        const seen: Observation[] = [];
        // As the client is told: that they are beside it, and of the experience
        let beside: number | undefined;
        const paid = () => seen.find(({ type, skillId }) => type === 'message.UpdateSkill' && skillId === Skill.AGILITY)?.tick;
        for (let tick = 0; tick < 14 && paid() === undefined; tick++) {
            seen.push(...(await time.advance(1)).observations);
            beside ??= where() === '2936,3355,0' ? time.tick : undefined;
        }
        const climbs = seen.find(({ type, id }) => type === 'self.animation' && id === 840)!.tick;
        const heard = seen.filter(({ type, soundId }) => type === 'message.PlaySound' && Number(soundId) === 2453);
        // OSRS 358 t1337 to t1342
        expect([climbs - beside!, paid()! - climbs]).toEqual([2, 3]);
        expect(heard.map(({ tick, delay }) => [tick - climbs, Number(delay)])).toEqual([[0, 40]]);
        expect(glides.mock.calls).toEqual([[expect.objectContaining({ x: 2934, y: 3355 }), 100, Glide.WEST, false, 30]]);
        glides.mockRestore();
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

    // From the start of each swing: its rope hangs over the middle of the six tiles it takes
    it.each([
        ['to Moss Giant Island', [2709, 3209], [2708, 3209], [2704, 3209]],
        ['back from it', [2705, 3205], [2706, 3205], [2709, 3205]],
    ] as [string, [number, number], [number, number], [number, number]][])('swings %s', async (_, from, [x, y], to) => {
        self().teleport(new Position(...from, 0));
        await time.advance(3);
        const before = xp();
        await clickThin(player, time, { x, y }, 'Swing-on');
        for (let tick = 0; tick < 15 && where() !== `${to},0`; tick++) {
            await time.advance(1);
        }
        expect(where()).toBe(`${to},0`);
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
        trainedTo(self(), 'agility', 30);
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
        trainedTo(self(), 'agility', 99);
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
