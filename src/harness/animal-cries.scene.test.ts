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
        scene.placePlayer({ at: FIELD });
        ({ time } = await scene.begin());
        for (let tick = 0; tick < TICKS; tick++) {
            for (const seen of (await time.advance(1)).observations) {
                if (seen.type === 'message.PlaySoundAtPosition') {
                    sounds.push({ tick: scene.world.currentTick, id: seen.soundId });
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
        ['cow', 'Moo', 70, 89],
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

    it('has the duckling answer two ticks after its mother asks', () => {
        const asked = said.mother.filter(({ words }) => words === 'Quack?').map(({ tick }) => tick);
        expect(asked.length).toBeGreaterThanOrEqual(3);
        expect(said.duckling).toEqual(asked.slice(0, said.duckling.length).map(tick => ({ tick: tick + 2, words: 'Eep!' })));
        expect(asked.length - said.duckling.length).toBeLessThanOrEqual(1);
    });

    it('lets each be heard', () => {
        expect(new Set(sounds.map(({ id }) => id))).toEqual(new Set([3044, 413, 412]));
    });
});
