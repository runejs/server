import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/** Malignius Mortifer at his work and with somebody who bothers him, where he stands, by the ticks OSRS recorded (364, 465 to 468). */
describe('Malignius Mortifer', () => {
    const CASTS = 8;
    const EVERY = 101;
    const [FIRE, FLAMES, SMOKE, FUNGUS, MUSHROOM] = [100, 78, 188, 9530, 9572];
    const CRIES: Record<string, [string, number]> = {
        'rs:zombie:2714': ['DUUUHHH', 905],
        'rs:skeleton:2715': ['Krrrrsssss', 902],
        'rs:ghost:2716': ['OooOOOooooOOOOooo', 903],
        'rs:skeleton_mage:2717': ['Krrrrsssss', 904],
    };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let malignius: Npc;
    const seen: (Observation & { at: number })[] = [];
    const placed: { at: number; sound: unknown }[] = [];
    const said: { at: number; words: string }[] = [];
    /** Who of the dead is about, tick by tick. */
    const dead: { at: number; key: string; near: boolean }[] = [];

    const now = (): number => scene.world.currentTick;
    /** The tick that is being played, for what is overheard in it. */
    const playing = (): number => now() + 1;
    const self = () => scene.world.findPlayer(scene.username)!;
    const passes = async (ticks: number): Promise<Observation[]> => {
        const all: Observation[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            const { observations } = await time.advance(1);
            all.push(...observations);
            seen.push(...observations.map(each => ({ ...each, at: now() })));
            for (const key of Object.keys(CRIES)) {
                for (const { position } of scene.world.findNpcsByKey(key)) {
                    const { x, y } = malignius.position;
                    dead.push({ at: now(), key, near: Math.max(Math.abs(position.x - x), Math.abs(position.y - y)) <= 2 });
                }
            }
        }
        return all;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 92 });
        scene.placePlayer({ at: { x: 2991, y: 3266 }, skills: { hitpoints: 99, defence: 99, attack: 99, strength: 99 } });
        malignius = await scene.world.spawnNpc('rs:malignius_mortifer', new Position(2991, 3269, 0), 'SOUTH', 5);
        const says = malignius.say.bind(malignius);
        jest.spyOn(malignius, 'say').mockImplementation(words => {
            said.push({ at: playing(), words });
            says(words);
        });
        const plays = activeWorld.playLocationSound.bind(activeWorld);
        jest.spyOn(activeWorld, 'playLocationSound').mockImplementation((...heard) => {
            const { x, y } = heard[0];
            if (Math.abs(x - 2991) < 12 && Math.abs(y - 3269) < 12) {
                placed.push({ at: playing(), sound: heard[2] });
            }
            plays(...heard);
        });
        ({ player, time } = await scene.begin());
        await passes(EVERY * CASTS + 40);
    }, 900_000);

    afterAll(async () => {
        jest.restoreAllMocks();
        await scene.destroy();
    });

    const ticksOf = (type: string, field: string, value: number): number[] =>
        seen.filter(each => each.type === type && Number((each as Record<string, unknown>)[field]) === value).map(({ at }) => at);
    const casts = (): number[] => said.filter(({ words }) => /potentiam|cohortes/.test(words)).map(({ at }) => at);

    it('casts every 101 ticks, and three ticks on something comes of it: one of the dead, or a fungus', () => {
        const ticks = casts();
        expect(ticks.length).toBeGreaterThanOrEqual(CASTS);
        expect(new Set(ticks.slice(1).map((tick, i) => tick - ticks[i]))).toEqual(new Set([EVERY]));
        expect(ticksOf('message.CreateProjectile', 'gfxId', FIRE)).toEqual(ticks);
        const kinds = ticks.slice(0, CASTS).map(tick => {
            expect(placed).toContainEqual({ at: tick, sound: 'rs:sound/zamorak_flame' });
            expect(ticksOf('message.CreateStationaryGFX', 'id', FLAMES)).toContain(tick + 3);
            const curse = said.find(({ at }) => at === tick + 3);
            const risen = dead.filter(({ at }) => at >= tick + 3 && at < tick + EVERY);
            if (curse) {
                expect(curse.words).toMatch(/^(Blast - fungi again!|Curses - more fungi!)$/);
                expect(risen).toEqual([]);
                expect(placed).toContainEqual({ at: tick + 3, sound: 'rs:sound/pick' });
                expect(ticksOf('message.CreateObject', 'id', FUNGUS)).toContain(tick + 3);
                expect(seen.filter(({ type, at }) => type === 'message.RemoveObject' && at === tick + 27).length).toBeGreaterThan(0);
                return 'fungus';
            }
            // There from the third tick to the twenty-seventh, by his side at the end, and smoke where it was
            expect(new Set(risen.map(({ key }) => key)).size).toBe(1);
            expect([risen[0].at, risen[risen.length - 1].at]).toEqual([tick + 3, tick + 26]);
            expect(risen.slice(-6).every(({ near }) => near)).toBe(true);
            expect(ticksOf('message.CreateStationaryGFX', 'id', SMOKE)).toContain(tick + 28);
            expect(placed).toContainEqual({ at: tick + 28, sound: 'rs:sound/smokepuff' });
            return 'dead';
        });
        expect(new Set(kinds)).toEqual(new Set(['fungus', 'dead']));
    });

    it('lets each of the dead be heard with a cry of its own', () => {
        const risen = seen.filter(({ type }) => type === 'message.PlaySoundAtPosition').map(({ soundId }) => Number(soundId));
        const about = new Set(dead.map(({ key }) => CRIES[key][1]));
        // Those that rose near enough to the player
        const cries = risen.filter(sound => sound >= 902 && sound <= 905);
        expect(cries.length).toBeGreaterThan(0);
        cries.forEach(cry => {
            expect(about).toContain(cry);
        });
    });

    it('turns whoever asks for his clothes into a mushroom for twelve ticks, who cannot walk off', async () => {
        const { x, y } = malignius.position;
        self().teleport(new Position(x, y - 1, 0));
        await time.advance(2);
        const conversation = new Conversation(player, time);
        const from = seen.length;
        const unseen = jest.spyOn(self(), 'setUnseen');
        await clickInView(player, time, `npc:${malignius.worldIndex}`, 'Talk-to');
        const advance = time.advance;
        time.advance = async ticks => {
            const passed = await advance.call(time, ticks);
            seen.push(...passed.observations.map(each => ({ ...each, at: now() })));
            return passed;
        };
        const lines = await conversation.through(['Where can I get clothes like those?']);
        // The box is shut with the spell, and the mushroom's own comes two ticks on
        await conversation.until('MMMmmph!');
        // Tick by tick: what comes in one advance is all put down to its last
        for (let tick = 0; tick < 14; tick++) {
            await time.advance(1);
        }
        time.advance = advance;
        expect(lines.join(' ')).toContain('stop bothering me?');
        expect(unseen.mock.calls).toEqual([[true], [false]]);
        const during = seen.slice(from);
        const tickOf = (type: string, field: string, value: number): number =>
            during.find(each => each.type === type && Number((each as Record<string, unknown>)[field]) === value)!.at;
        const spell = tickOf('message.PlaySound', 'soundId', 229);
        expect(tickOf('message.PlaySound', 'soundId', 907) - spell).toBe(2);
        expect(tickOf('message.CreateObject', 'id', MUSHROOM) - spell).toBe(2);
        expect(tickOf('message.PlaySound', 'soundId', 908) - spell).toBe(14);
        expect(self().lock.has('cutscene')).toBe(false);
    }, 120_000);
});
