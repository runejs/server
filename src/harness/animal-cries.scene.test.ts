import { SeededRandomSource } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** Cows and ducks by themselves in a field, listened to for five hundred ticks: who says what, how often, and how it sounds. */
describe('animals by themselves', () => {
    const TICKS = 500;
    const FIELD = { x: 3254, y: 3266 };

    let scene: Scene;
    let time: Lockstep;
    const said: Record<string, { tick: number; words: string }[]> = {};
    const sounds: { tick: number; id: unknown }[] = [];
    /** What the client is shown of the cow: when she bends down to the grass, and when she moos. */
    const cow = { grazes: [] as number[], moos: [] as number[] };
    const COW_GRAZES = 1735;
    let vulture: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 76 });
        const animals = {
            cow: await scene.spawnNpc('rs:cow', { x: FIELD.x + 2, y: FIELD.y }),
            drake: await scene.spawnNpc('rs:duck', { x: FIELD.x, y: FIELD.y + 2 }),
            mother: await scene.spawnNpc('rs:duck:45', { x: FIELD.x - 1, y: FIELD.y + 1 }),
            duckling: await scene.spawnNpc('rs:duckling', { x: FIELD.x - 2, y: FIELD.y + 1 }),
        };
        for (const [name, npc] of Object.entries(animals) as [string, Npc][]) {
            said[name] = [];
            const say = npc.say.bind(npc);
            jest.spyOn(npc, 'say').mockImplementation((words: string) => {
                said[name].push({ tick: scene.world.currentTick, words });
                return say(words);
            });
        }
        vulture = await scene.spawnNpc('rs:vulture:3675', { x: FIELD.x + 3, y: FIELD.y + 3 });
        scene.placePlayer({ at: FIELD });
        ({ time } = await scene.begin());
        for (let tick = 0; tick < TICKS; tick++) {
            for (const seen of (await time.advance(1)).observations) {
                if (seen.type === 'message.PlaySoundAtPosition') {
                    sounds.push({ tick: scene.world.currentTick, id: seen.soundId });
                } else if (seen.type === 'npc.animation' && seen.animation === COW_GRAZES) {
                    cow.grazes.push(scene.world.currentTick);
                } else if (seen.type === 'npc.chat' && seen.text === 'Moo') {
                    cow.moos.push(scene.world.currentTick);
                }
            }
        }
    }, 600_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const waitsOf = (name: string, words: string) => {
        const ticks = said[name].filter(each => each.words === words).map(({ tick }) => tick);
        return ticks.slice(1).map((tick, i) => tick - ticks[i]);
    };

    it.each([
        ['drake', 'Quack!', 50, 99],
        ['mother', 'Quack!', 50, 99],
    ])('has the %s say "%s" every %i to %i ticks', (name, words, least, most) => {
        const waits = waitsOf(name, words);
        expect(waits.length).toBeGreaterThanOrEqual(3);
        waits.forEach(wait => {
            expect(wait).toBeGreaterThanOrEqual(least);
            expect(wait).toBeLessThanOrEqual(most);
        });
    });

    it('has the cow graze every 70 to 89 ticks, and moo some of those times and at no other', () => {
        const waits = cow.grazes.slice(1).map((tick, i) => tick - cow.grazes[i]);
        expect(waits.length).toBeGreaterThanOrEqual(4);
        waits.forEach(wait => {
            expect(wait).toBeGreaterThanOrEqual(70);
            expect(wait).toBeLessThanOrEqual(89);
        });
        expect(cow.moos.length).toBeGreaterThanOrEqual(1);
        expect(cow.grazes).toEqual(expect.arrayContaining(cow.moos));
    });

    it('has the duckling answer two ticks after its mother asks', () => {
        const asked = said.mother.filter(({ words }) => words === 'Quack?').map(({ tick }) => tick);
        expect(asked.length).toBeGreaterThanOrEqual(3);
        expect(said.duckling).toEqual(asked.slice(0, said.duckling.length).map(tick => ({ tick: tick + 2, words: 'Eep!' })));
        expect(asked.length - said.duckling.length).toBeLessThanOrEqual(1);
    });

    it('lets each be heard', () => {
        expect(new Set(sounds.map(({ id }) => id))).toEqual(new Set([3044, 413, 412]));
    });

    it('has a vulture take off and land, the other bird a tick after the movement', async () => {
        const moves = jest.spyOn(vulture, 'playAnimation');
        // Every look finds it is time
        const dice = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0);
        const seen: { moves: unknown[]; id: number }[] = [];
        for (let tick = 0; tick < 60; tick++) {
            moves.mockClear();
            await time.advance(1);
            seen.push({ moves: moves.mock.calls.map(([movement]) => (movement as { id: number }).id), id: vulture.id });
        }
        dice.mockRestore();
        const up = seen.findIndex(({ moves: [first] }) => first === 2022);
        expect(up).toBeGreaterThanOrEqual(0);
        expect([seen[up].id, seen[up + 1].id]).toEqual([3675, 3676]);
        const down = seen.findIndex(({ moves: [first] }, tick) => tick > up && first === 2023);
        expect(down).toBeGreaterThan(up);
        expect([seen[down].id, seen[down + 1].id]).toEqual([3676, 3675]);
    });
});
