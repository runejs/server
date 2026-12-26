import { SeededRandomSource } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import type { Animation } from '@engine/world/actor/update-flags';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { told } from './util/told';

/** The soldiers' camp in Burthorpe with everybody the world has there, watched for three hundred ticks: who does what, and how often. */
describe("the Imperial Guard's camp", () => {
    const TICKS = 300;
    const BY_THE_DRILL = { x: 2896, y: 3535 };

    interface Done {
        tick: number;
        id?: number;
        delay?: number;
        words?: string;
    }

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let lines: string[];
    const done = new Map<Npc, Done[]>();
    let steps: Position[];

    const camp = (key: string): Npc[] => scene.world.findNearbyNpcs(new Position(2896, 3535), 21).filter(npc => npc.key === key);
    const only = (key: string): Npc => {
        const [npc, another] = camp(key);
        expect(another).toBeUndefined();
        return npc;
    };
    const movesOf = (npc: Npc): Done[] => done.get(npc)!.filter(({ id }) => id !== undefined);
    const wordsOf = (npc: Npc): Done[] => done.get(npc)!.filter(({ words }) => words !== undefined);
    const waitsOf = (all: Done[]): number[] => all.slice(1).map(({ tick }, i) => tick - all[i].tick);
    const within = (all: number[], least: number, most: number): void => {
        expect(all.length).toBeGreaterThan(5);
        expect(all.filter(wait => wait < least || wait > most)).toEqual([]);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1063, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BY_THE_DRILL });
        ({ player, time } = await scene.begin());
        lines = told(scene.world.findPlayer(scene.username)!);
        for (const npc of scene.world.findNearbyNpcs(new Position(2896, 3535), 21)) {
            const own: Done[] = [];
            done.set(npc, own);
            const { playAnimation, say } = npc;
            npc.playAnimation = (movement: number | Animation | null) => {
                const { id, delay } = typeof movement === 'number' ? { id: movement, delay: 0 } : (movement ?? { id: -1, delay: 0 });
                own.push({ tick: scene.world.currentTick, id, delay });
                playAnimation.call(npc, movement);
            };
            npc.say = (words: string) => {
                own.push({ tick: scene.world.currentTick, words });
                say.call(npc, words);
            };
        }
        const shouter = only('rs:sergeant:1062');
        steps = [];
        for (let tick = 0; tick < TICKS; tick++) {
            await time.advance(1);
            steps.push(shouter.position.copy());
        }
    }, 600_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the ten soldiers drill with their sergeant, every fifth tick and a little after them', () => {
        const drill = movesOf(only('rs:sergeant'));
        expect(new Set(waitsOf(drill))).toEqual(new Set([5]));
        expect(new Set(drill.map(({ id }) => id))).toEqual(new Set([422, 423, 424, 425]));
        const soldiers = camp('rs:soldier:1063');
        expect(soldiers).toHaveLength(10);
        for (const soldier of soldiers) {
            expect(movesOf(soldier)).toEqual(drill.map(({ tick, id }) => ({ tick, id, delay: 40 })));
        }
    });

    it('has the two by the dummies punch and kick, and the three by the fire eat', () => {
        const training = camp('rs:soldier:1064');
        expect(training).toHaveLength(2);
        for (const soldier of training) {
            const blows = movesOf(soldier).filter(({ id }) => id !== 855);
            within(waitsOf(blows), 4, 6);
            expect(new Set(blows.map(({ id }) => id))).toEqual(new Set([422, 423]));
        }
        for (const key of ['rs:soldier:1066', 'rs:soldier:1067', 'rs:soldier:1068']) {
            const bites = movesOf(only(key));
            within(waitsOf(bites), 5, 10);
            expect(new Set(bites.map(({ id }) => id))).toEqual(new Set([1145]));
        }
    });

    it('has the nearer soldier answer the other sergeant two ticks after a shout, who stands still for it', () => {
        const sergeant = only('rs:sergeant:1062');
        const shouts = wordsOf(sergeant);
        expect(shouts.length).toBeGreaterThanOrEqual(4);
        expect(waitsOf(shouts).filter(wait => wait < 26)).toEqual([]);
        const training = camp('rs:soldier:1064');
        const answers = training
            .flatMap(soldier => wordsOf(soldier).map(({ tick, words }) => ({ tick, words, y: soldier.position.y })))
            .sort((a, b) => a.tick - b.tick);
        const first = scene.world.currentTick - TICKS + 1;
        const where = (tick: number): Position => steps[tick - first];
        const heard = shouts.filter(({ tick }) => tick + 2 <= scene.world.currentTick);
        expect(answers).toEqual(heard.map(({ tick }) => ({ tick: tick + 2, words: 'Yes sir!', y: where(tick).y > 3532 ? 3533 : 3531 })));
        for (const { tick } of heard) {
            expect([where(tick - 1), where(tick), where(tick + 1)].every(at => at.equals(where(tick)))).toBe(true);
        }
        expect(steps.filter(({ x, y }) => Math.abs(x - 2900) > 2 || Math.abs(y - 3532) > 2)).toEqual([]);
    });

    const talkTo = async (npc: Npc): Promise<void> => {
        const seen = (await player.look(14)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
    };

    it.each([
        ['rs:sergeant', 'The Sergeant is busy training the soldiers.'],
        ['rs:soldier:1064', 'The soldier is busy training.'],
        ['rs:soldier:1067', 'The soldier is busy eating.'],
    ])('has %s too busy for a talk', async (key, line) => {
        lines.length = 0;
        await talkTo(camp(key)[0]);
        for (let tick = 0; tick < 20 && !lines.includes(line); tick++) {
            await time.advance(1);
        }
        expect(lines).toContain(line);
    });

    it('has those who walk about answer in Latin', async () => {
        const dice = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0);
        try {
            const soldier = await scene.spawnNpc('rs:soldier:1065', { x: 2897, y: 3534 });
            await time.advance(1);
            await talkTo(soldier);
            const said = await talkThrough(player, time, []);
            expect(said).toContain('Furnulum pani nolo.');
            expect(said).toContain('Are you insulting me in Latin?');
        } finally {
            dice.mockRestore();
        }
    });

    it('has the wounded one on the way up to Death Plateau warn the player, and lie as they lay', async () => {
        scene.world.findPlayer(scene.username)!.teleport(new Position(2841, 3587));
        await time.advance(3);
        const [soldier] = scene.world.findNearbyNpcs(new Position(2840, 3589), 3).filter(({ key }) => key === 'rs:soldier:1069');
        await talkTo(soldier);
        const said = await talkThrough(player, time, []);
        expect(said).toContain('Urrrgggh.....');
        expect(said).toContain("Don't go up there!");
        expect(soldier.metadata.faceActor).toBeUndefined();
    });
});
