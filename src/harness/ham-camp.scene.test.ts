import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Animation } from '@engine/world/actor/update-flags';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { AMENS, VERSES } from '@plugins/npcs/ham/sermon';
import { HAM_CLOTHING } from '@plugins/skills/thieving/ham-members.plugin';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** The camp of the Humans Against Monsters with everybody the world has there, watched for three hundred ticks and then spoken to. */
describe('the H.A.M. camp', () => {
    const TICKS = 300;
    const BEFORE_THE_DEACON = new Position(3165, 9632);

    interface Done {
        tick: number;
        id?: number;
        words?: string;
        at: Position;
    }

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const done = new Map<Npc, Done[]>();
    /** What the client showed over people's heads. */
    const seen: string[] = [];
    const whereabouts: Position[] = [];

    const self = () => scene.world.findPlayer(scene.username)!;
    const camp = (key: string): Npc[] => scene.world.npcList.filter(npc => npc?.exists && npc.key === key);
    const wordsOf = (npc: Npc): Done[] => done.get(npc)!.filter(({ words }) => words !== undefined);
    const movesOf = (npc: Npc): Done[] => done.get(npc)!.filter(({ id }) => id !== undefined);
    const ticksOf = (all: Done[]): number[] => all.map(({ tick }) => tick);
    const waitsOf = (ticks: number[]): number[] => ticks.slice(1).map((tick, i) => tick - ticks[i]);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1713, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BEFORE_THE_DEACON, inventory: HAM_CLOTHING.map(gameId) });
        ({ player, time } = await scene.begin());
        for (const npc of ['rs:h_a_m_deacon', 'rs:h_a_m_member:1716', 'rs:h_a_m_member:1717'].flatMap(camp)) {
            const own: Done[] = [];
            done.set(npc, own);
            const { playAnimation, say } = npc;
            npc.playAnimation = (movement: number | Animation | null) => {
                const id = typeof movement === 'number' ? movement : (movement?.id ?? -1);
                own.push({ tick: scene.world.currentTick, id, at: npc.position.copy() });
                playAnimation.call(npc, movement);
            };
            npc.say = (words: string) => {
                own.push({ tick: scene.world.currentTick, words, at: npc.position.copy() });
                say.call(npc, words);
            };
        }
        const [deacon] = camp('rs:h_a_m_deacon');
        for (let tick = 0; tick < TICKS; tick++) {
            const { observations } = await time.advance(1);
            seen.push(...observations.filter(({ type }) => type === 'npc.chat').map(({ text }) => String(text)));
            whereabouts.push(deacon.position.copy());
        }
    }, 600_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has its deacon preach verse after verse, a line and a gesture every three ticks, on one spot', () => {
        const [deacon, another] = camp('rs:h_a_m_deacon');
        expect(another).toBeUndefined();
        const lines = wordsOf(deacon);
        expect(movesOf(deacon).map(({ tick }) => tick)).toEqual(ticksOf(lines));
        expect(new Set(movesOf(deacon).map(({ id }) => id))).toEqual(new Set([1670, 1671, 1672]));
        const verses: Done[][] = [];
        for (const line of lines) {
            const last = verses.at(-1);
            if (last && line.tick - last.at(-1)!.tick === 3) {
                last.push(line);
            } else {
                verses.push([line]);
            }
        }
        // The watch may have begun in the first and ended in the last
        const whole = verses.slice(1, -1);
        expect(whole.length).toBeGreaterThan(8);
        for (const verse of whole) {
            expect(VERSES).toContainEqual(verse.map(({ words }) => words));
            expect(verse.every(({ at }) => at.equals(verse[0].at))).toBe(true);
        }
        expect(new Set(whole.map(([{ words }]) => words)).size).toBeGreaterThan(3);

        // One of the six answers three ticks after its last line, and another verse begins nine to thirteen ticks on
        const flock = camp('rs:h_a_m_member:1717');
        expect(flock).toHaveLength(6);
        const answers = flock.flatMap(wordsOf).sort((a, b) => a.tick - b.tick);
        const endOf = (verse: Done[]): number => verse.at(-1)!.tick + 3;
        const last = verses.at(-1)![0].tick;
        expect(ticksOf(answers).filter(tick => tick < last)).toEqual(verses.slice(0, -1).map(endOf));
        expect(answers.filter(({ words }) => !AMENS.includes(words!))).toEqual([]);
        expect(new Set(answers.map(({ at }) => `${at.x},${at.y}`)).size).toBeGreaterThan(2);
        const between = verses.slice(1).map(([first], i) => first.tick - endOf(verses[i]));
        expect(between.filter(wait => wait < 9 || wait > 13)).toEqual([]);

        // Between them he goes to and fro, two tiles at most
        expect(new Set(whereabouts.map(({ x, y }) => `${x},${y}`)).size).toBeGreaterThan(2);
        expect(whereabouts.filter(({ x, y }) => Math.abs(x - 3165) > 2 || Math.abs(y - 9628) > 2)).toEqual([]);
        // And the player reads it all over their heads
        expect(seen).toEqual(expect.arrayContaining([whole[0][0].words, answers[0].words]));
    });

    it('has five eat, a bite every ten to twenty ticks, turned to their fires', () => {
        const eating = camp('rs:h_a_m_member:1716');
        expect(eating).toHaveLength(5);
        for (const member of eating) {
            const bites = movesOf(member);
            expect(bites.length).toBeGreaterThan(12);
            expect(new Set(bites.map(({ id }) => id))).toEqual(new Set([1145]));
            expect(waitsOf(ticksOf(bites)).filter(wait => wait < 10 || wait > 20)).toEqual([]);
        }
        const looks = eating
            .map(({ position: { x, y }, faceDirection }) => [x, y, faceDirection])
            .sort(([a], [b]) => Number(a) - Number(b));
        expect(looks).toEqual([
            [3151, 9625, 4],
            [3153, 9625, 3],
            [3180, 9630, 2],
            [3181, 9632, 6],
            [3182, 9631, 3],
        ]);
    });

    const talkTo = async (npc: Npc, choices: string[]): Promise<string> => {
        const shown = (await player.look(14)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, shown.ref, 'Talk-to');
        return talkThrough(player, time, choices);
    };
    const visit = async (npc: Npc): Promise<void> => {
        // They stroll along the walls of the cave, where not every side of them is ground
        const { position, instance } = npc;
        const beside = [
            [0, -1],
            [0, 1],
            [-1, 0],
            [1, 0],
        ].map(([dx, dy]) => new Position(position.x + dx, position.y + dy, position.level));
        self().teleport(beside.find(tile => canStandAt(instance, tile) && hasLineOfSight(tile, position, 1, 1, instance))!);
        await time.advance(3);
    };

    it('has one who kneels tell what they are all there for, and kneel on', async () => {
        const member = camp('rs:h_a_m_member:1717').find(({ position }) => position.x === 3166)!;
        const said = await talkTo(member, [
            'Who are you and what do you do here?',
            "What do you think you're going to achieve?",
            'Where did all you people come from?',
        ]);
        expect(said).toContain("I'm a strong believer in the non-monsters policy");
        expect(said).toContain("But there aren't that many ferocious beasts");
        expect(said).toContain('Most of us came from small towns');
        expect(said).not.toContain('correctly attired');
        expect(member.metadata.faceActor).toBeUndefined();
    }, 240_000);

    it('has a guard greet whoever wears all that they wear', async () => {
        for (const piece of HAM_CLOTHING) {
            await player.click(`item:${self().inventory.findIndex(piece)}`, 'Wear');
            await time.advance(2);
        }
        const [guard] = camp('rs:h_a_m_guard');
        await visit(guard);
        const said = await talkTo(guard, ['What are all you people doing here?', 'Ok, thanks.']);
        expect(said).toMatch(/Hello, (brother|sister), you fit in much better/);
        expect(
            ['Many of us disagree', 'totally in awe of Johanhus', "We're against the monsters"].filter(why => said.includes(why)),
        ).toHaveLength(1);
    }, 240_000);

    it('has their leader speak for his mission, and Jimmy greet a fellow prisoner', async () => {
        const [leader] = camp('rs:johanhus_ulsbrecht');
        await visit(leader);
        const said = await talkTo(leader, ['What kind of organisation is this?', 'Who are you and what do you do here?', 'Ok, thanks.']);
        expect(said).toContain('to our organisation');
        expect(said).toContain("We're a proactive organisation");
        expect(said).toContain('My name is Johanhus');
        const [jimmy] = camp('rs:jimmy_the_chisel');
        await visit(jimmy);
        expect(await talkTo(jimmy, [])).toContain('Hello mate!');
    }, 240_000);
});
