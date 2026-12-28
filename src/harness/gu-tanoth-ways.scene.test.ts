import * as config from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { leadsTo } from './util/leads-to';
import { questAt } from './util/quest-at';
import { trainedTo } from './util/trained-to';

/**
 * The ways about Gu'Tanoth: from the road through every part of the city to its farthest, and all the way back out, each part's
 * ground leading on foot from where one way lands to where the next is used, so that nobody let in is shut in.
 */
type Tile = [x: number, y: number];
interface Way {
    id: number;
    option: string;
    back: number;
    from: Tile;
    to: Tile;
}
/** The city's two parts, each from the road: every way going in, where it is used from and where it lands. */
const MAIN_CITY: Way[] = [
    { id: 2788, back: 2788, option: 'Open', from: [2504, 3062], to: [2503, 3062] },
    { id: 2832, back: 2832, option: 'Climb-over', from: [2506, 3012], to: [2508, 3012] },
    { id: 2830, back: 2831, option: 'Jump-From', from: [2531, 3026], to: [2530, 3029] },
];
const EAST_PART: Way[] = [{ id: 2786, back: 2786, option: 'Open', from: [2550, 3028], to: [2550, 3027] }];
const YANILLE: Tile = [2560, 3098];
const OGRE_AT = { x: 2505, y: 3052 };

describe("Gu'Tanoth's ways", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let ogre: Npc;
    let guard: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const where = (): Tile => [self().position.x, self().position.y];
    /** Clicked in the client, as some stand on raised ground that it shows as the floor below. */
    const use = async (id: number, option: string, from: Tile) => {
        self().teleport(new Position(...from, 0));
        await time.advance(4);
        const away = (e: { at: { x: number; y: number } }) => Math.abs(e.at.x - from[0]) + Math.abs(e.at.y - from[1]);
        const [way] = (await player.look(8)).entities.filter(e => e.type === 'object' && e.id === id).sort((a, b) => away(a) - away(b));
        expect([id, !!way]).toEqual([id, true]);
        await clickInView(player, time, way.ref, option);
        await time.advance(10);
    };
    const told = async () => JSON.stringify([await player.interfaces(), (await player.look(0)).chat]);
    const shutTalk = async () => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 84 });
        scene.placePlayer({ at: { x: 2508, y: 3062 }, skills: { agility: 24, hitpoints: 99 } });
        // An ogre in the first part of the city, away from its ways, and the guard who minds the jump
        ogre = (await scene.spawnNpc('rs:ogre', { ...OGRE_AT }, 'WEST', { respawn: false }))!;
        guard = (await scene.spawnNpc('rs:ogre_guard:861', { x: 2532, y: 3025 }, 'WEST', { respawn: false }))!;
        // Who keeps the two gates and the low wall
        await scene.spawnNpc('rs:ogre_guard:859', { x: 2507, y: 3062 }, 'WEST', { respawn: false });
        await scene.spawnNpc('rs:ogre_guard:858', { x: 2549, y: 3031 }, 'SOUTH', { respawn: false });
        await scene.spawnNpc('rs:ogre_guard:860', { x: 2503, y: 3012 }, 'EAST', { respawn: false });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        // Known to every guard: the relic shown, the rock cake eaten, the gold paid
        questAt(self(), 'rs:watch_tower', 4, { bits: 2 << 10, gold: 2 });
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('asks 25 Agility of the jump out over the chasm, and none of the jump back', async () => {
        await use(2830, 'Jump-From', [2531, 3026]);
        expect(where()).toEqual([2531, 3026]);
        expect(await told()).toContain('You need an Agility level of 25 to attempt this jump.');
        await use(2831, 'Jump-From', [2530, 3029]);
        expect(where()).toEqual([2531, 3026]);
        await shutTalk();
        trainedTo(self(), 'agility', 25);
    });

    it.each([
        ['the main city, over the low wall and across the chasm', MAIN_CITY],
        ['the eastern part', EAST_PART],
    ])(
        'goes from Yanille through %s, and all the way out again',
        async (_, ways) => {
            const { instance } = self();
            let ground = YANILLE;
            for (const { id, option, from, to } of ways) {
                expect([id, leadsTo(instance, ground, from)]).toEqual([id, true]);
                await use(id, option, from);
                if (id === 2830) {
                    self().inventory.add({ itemId: config.findItem('rs:coins')!.gameId, amount: 20 });
                    await talkThrough(player, time, ["Okay, I'll pay it."]);
                    await time.advance(4);
                }
                expect([id, where()]).toEqual([id, to]);
                ground = to;
                await shutTalk();
            }
            for (const { back, option, from, to } of [...ways].reverse()) {
                expect([back, leadsTo(instance, ground, to)]).toEqual([back, true]);
                await use(back, option, to);
                expect([back, where()]).toEqual([back, from]);
                ground = from;
                await shutTalk();
            }
            expect(leadsTo(instance, ground, YANILLE)).toBe(true);
        },
        120_000,
    );

    it('has its guards turn away whoever they do not know, but lets them out', async () => {
        questAt(self(), 'rs:watch_tower', 0);
        for (const [step, line] of [
            [MAIN_CITY[0], 'Stop, creature!'],
            [MAIN_CITY[1], 'You are for the cooking pot!'],
            [EAST_PART[0], 'Halt! You cannot pass here.'],
        ] as const) {
            await use(step.id, step.option, step.from);
            expect(where()).toEqual(step.from);
            expect(await told()).toContain(line);
            await shutTalk();
            await use(step.back, step.option, step.to);
            expect(where()).toEqual(step.from);
        }
    });

    it('pays the guard by the chasm 20 coins to jump, and is stopped without them', async () => {
        const coins = config.findItem('rs:coins')!.gameId;
        expect(guard.exists).toBe(true);
        expect(self().inventory.amount(coins)).toBe(0);
        const answer = async (choice: string) => {
            await use(2830, 'Jump-From', [2531, 3026]);
            await talkThrough(player, time, [choice]);
            await time.advance(6);
        };
        self().inventory.add({ itemId: coins, amount: 25 });
        await answer("Okay, I'll pay it.");
        expect(where()).toEqual([2530, 3029]);
        expect(self().inventory.amount(coins)).toBe(5);
        await shutTalk();
        await answer("Okay, I'll pay it.");
        expect(where()).toEqual([2531, 3026]);
        expect(self().inventory.amount(coins)).toBe(5);
    }, 60_000);

    it('is set upon by an ogre inside, and gets out by the gate with it on their heels', async () => {
        self().skills.setLevel('hitpoints', 99);
        self().teleport(new Position(2503, 3053, 0));
        for (let tick = 0; tick < 20 && self().skills.getLevel('hitpoints') === 99; tick++) {
            await time.advance(1);
            // Its blows can miss: that it has come for the player is enough
            if (ogre.metadata.lastPosition && !(ogre.position.x === OGRE_AT.x && ogre.position.y === OGRE_AT.y)) {
                break;
            }
        }
        const apart = () => Math.max(Math.abs(ogre.position.x - self().position.x), Math.abs(ogre.position.y - self().position.y));
        let chased = 0;
        for (let tick = 0; tick < 60 && !(where()[0] === 2503 && where()[1] === 3062); tick++) {
            // Clicked on again and again, as anyone would who stops to hit back
            if (tick % 3 === 0) {
                await player.walkTo(2503, 3062);
            }
            await time.advance(1);
            chased += apart() <= 4 && ogre.position.y > OGRE_AT.y ? 1 : 0;
        }
        expect(where()).toEqual([2503, 3062]);
        expect(chased).toBeGreaterThan(0);
        const gate = (await player.look(5)).entities.find(e => e.type === 'object' && e.id === 2788)!;
        await clickInView(player, time, gate.ref, 'Open');
        for (let tick = 0; tick < 10 && where()[0] !== 2504; tick++) {
            await time.advance(1);
        }
        expect(where()).toEqual([2504, 3062]);
        expect(ogre.exists).toBe(true);
    }, 60_000);
});
