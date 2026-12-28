import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/** Those who are heard whether or not anybody is about: three asleep, one at his washing, a toad, and a fisherman who is only seen, called to a field and listened to. */
describe('creatures heard by themselves', () => {
    const TICKS = 420;
    const FIELD = { x: 3254, y: 3266 };
    const [ZEDS, SNORE, WASHING, CROAK] = [277, 869, 1500, 1458];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let guard: Npc;
    const zeds: Record<string, number[]> = { guard: [], troll: [], twig: [] };
    const twigSnores: number[] = [];
    const heard: Record<number, number[]> = { [SNORE]: [], [WASHING]: [], [CROAK]: [] };
    const words: string[] = [];
    const casts: number[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 91 });
        guard = await scene.spawnNpc('rs:guard:2704', { x: FIELD.x + 2, y: FIELD.y });
        const troll = await scene.spawnNpc('rs:guard:1150', { x: FIELD.x, y: FIELD.y + 2 });
        await scene.spawnNpc('rs:tegid', { x: FIELD.x - 3, y: FIELD.y });
        const toad = await scene.spawnNpc('rs:swamp_toad', { x: FIELD.x, y: FIELD.y - 2 });
        const twig = await scene.spawnNpc('rs:twig:1128', { x: FIELD.x - 3, y: FIELD.y + 2 });
        for (const [name, npc] of Object.entries({ guard, troll, twig })) {
            const shows = npc.playGraphics.bind(npc);
            jest.spyOn(npc, 'playGraphics').mockImplementation(graphic => {
                expect(graphic).toMatchObject({ id: ZEDS });
                // The tick that is being played: the world counts it once it is over
                zeds[name].push(scene.world.currentTick + 1);
                shows(graphic);
            });
        }
        const fisherman = await scene.spawnNpc('rs:fisherman:1302', { x: FIELD.x - 2, y: FIELD.y - 3 });
        const moves = fisherman.playAnimation.bind(fisherman);
        jest.spyOn(fisherman, 'playAnimation').mockImplementation(movement => {
            expect(movement).toBe(622);
            casts.push(scene.world.currentTick);
            moves(movement);
        });
        const says = toad.say.bind(toad);
        jest.spyOn(toad, 'say').mockImplementation(line => {
            words.push(line);
            says(line);
        });
        scene.placePlayer({ at: FIELD });
        ({ player, time } = await scene.begin());
        for (let tick = 0; tick < TICKS; tick++) {
            for (const { type, soundId } of (await time.advance(1)).observations) {
                if (type === 'message.PlaySoundAtPosition') {
                    heard[Number(soundId)]?.push(scene.world.currentTick);
                } else if (type === 'message.PlaySound' && soundId === SNORE) {
                    twigSnores.push(scene.world.currentTick);
                }
            }
        }
    }, 600_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const waits = (ticks: number[]): number[] => ticks.slice(1).map((tick, i) => tick - ticks[i]);
    const range = (ticks: number[]): number[] => [Math.min(...waits(ticks)), Math.max(...waits(ticks))];

    it('has the guard snore every 5 to 7 ticks and the troll every 8 to 16, each snore seen as well', () => {
        expect(range(zeds.guard)).toEqual([5, 7]);
        const [least, most] = range(zeds.troll);
        expect(least).toBeGreaterThanOrEqual(8);
        expect(most).toBeLessThanOrEqual(16);
        const [first] = heard[SNORE];
        expect(heard[SNORE]).toEqual([...zeds.guard, ...zeds.troll].filter(tick => tick >= first).sort((a, b) => a - b));
    });

    it('has Twig, asleep by the cells, seen to sleep every 8 to 16 ticks and heard the tick after', () => {
        const [least, most] = range(zeds.twig);
        expect(least).toBeGreaterThanOrEqual(8);
        expect(most).toBeLessThanOrEqual(16);
        const [first] = twigSnores;
        const seen = zeds.twig.map(tick => tick + 1).filter(tick => tick >= first && tick <= twigSnores[twigSnores.length - 1]);
        expect(twigSnores.length).toBeGreaterThan(20);
        expect(twigSnores).toEqual(seen);
    });

    it('has Tegid wash every 2 to 7 ticks, and a toad croak or say "Ribbit" every 75 to 99', () => {
        expect(range(heard[WASHING])).toEqual([2, 7]);
        const [least, most] = range(heard[CROAK]);
        expect(least).toBeGreaterThanOrEqual(75);
        expect(most).toBeLessThanOrEqual(99);
        expect(words.length).toBeGreaterThanOrEqual(heard[CROAK].length);
        words.forEach(word => {
            expect(['Croak', 'Ribbit']).toContain(word);
        });
    });

    it('has the fisherman cast every 30 ticks', () => {
        expect(range(casts)).toEqual([30, 30]);
    });

    it('lets the guard sleep who is spoken to', async () => {
        const mumbles = jest.spyOn(guard, 'say');
        await clickInView(player, time, `npc:${guard.worldIndex}`, 'Talk-to');
        expect(await new Conversation(player, time).through([])).toContain('Maybe I should let him sleep.');
        expect(mumbles).toHaveBeenCalledTimes(1);
        expect(mumbles.mock.calls[0][0]).toMatch(/zzzzz|heh heh|kebab|donuts/);
    });
});
