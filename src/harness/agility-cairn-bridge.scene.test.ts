import { SeededRandomSource } from '@engine/util/rng';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { shortcutUser } from './util/use-shortcut';

/**
 * The rope bridge to Cairn Isle, run over westwards as OSRS records it: a fall (cap73 t2784 to t2799) and a crossing (cap75 t4784 to
 * t4787), each decided three ticks after coming near.
 */
type Tile = [number, number];
const EAST: Tile = [2787, 2979];
const WEST: Tile = [2771, 2979];
const STUMBLE_LOOP = 2493;
const POOL_PLOP = 1658;

describe('the rope bridge to Cairn Isle', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let put: ReturnType<typeof shortcutUser>['put'];
    const self = () => scene.world.findPlayer(scene.username)!;

    /** Runs for the island with the dice as given, and has what came in each tick from the first one near the bridge. */
    const runsOver = async (roll: number, ticks: number) => {
        await put(EAST);
        const xp = self().skills.agility.exp;
        const cries = jest.spyOn(self(), 'forceChat');
        const dice = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(roll);
        const seen: { at: Tile; lines: string[]; sounds: number[]; hits: number[] }[] = [];
        try {
            await player.walkTo(...WEST);
            for (let i = 0; i < 10 && self().position.x > 2783; i++) {
                await time.advance(1);
            }
            for (let i = 0; i < ticks; i++) {
                const { observations } = await time.advance(1);
                const all = (type: string, key: string) => observations.filter(o => o.type === type).map(o => o[key]);
                seen.push({
                    at: [self().position.x, self().position.y],
                    lines: (all('message.ReceiveChatboxMessage', 'message') as string[]).filter(line => !line.includes('music track')),
                    sounds: all('message.PlaySound', 'soundId') as number[],
                    hits: all('self.hit', 'damage') as number[],
                });
            }
            return { seen, cries: cries.mock.calls.map(([words]) => words), xp: self().skills.agility.exp - xp };
        } finally {
            dice.mockRestore();
            cries.mockRestore();
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 73 });
        scene.placePlayer({ at: { x: EAST[0], y: EAST[1] }, skills: { agility: 40, hitpoints: 37 }, settings: { runEnabled: true } });
        ({ player, time } = await scene.begin());
        ({ put } = shortcutUser(scene, player, time));
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is crossed by who keeps their balance, told so once, with 10 XP', async () => {
        const { seen, xp } = await runsOver(0, 12);
        expect(seen.flatMap(({ lines }, i) => lines.map(line => [i, line]))).toEqual([
            [2, 'You manage to keep your balance on the bridge.'],
        ]);
        expect(seen.at(-1)!.at).toEqual(WEST);
        expect(xp).toBeCloseTo(10);
    });

    it('drops who does not into the river, and they swim ashore hurt, as recorded', async () => {
        const { seen, cries, xp } = await runsOver(0.999, 20);
        const fall = seen.findIndex(({ lines }) => lines.includes('You fall!'));
        expect(fall).toBe(2);
        const since = seen.slice(fall);
        expect(since[0]).toMatchObject({ at: [2779, 2979], sounds: expect.arrayContaining([STUMBLE_LOOP]) });
        // Off the bridge, in with a splash, down the river and to its bank: where the recording has them on these ticks
        const at = [1, 2, 3, 5, 7, 9, 10, 12].map(tick => [tick, ...since[tick].at]);
        expect(at).toEqual([
            [1, 2778, 2978],
            [2, 2778, 2978],
            [3, 2778, 2977],
            [5, 2778, 2975],
            [7, 2779, 2973],
            [9, 2780, 2971],
            [10, 2781, 2972],
            [12, 2782, 2971],
        ]);
        expect(since[2].sounds).toContain(POOL_PLOP);
        expect(since[12].lines).toEqual([
            'You just manage to drag your pitiful frame onto the river bank.',
            'Though you nearly drowned in the river!',
        ]);
        // Three hurts at once, of which the 435's client shows two a tick
        expect([since[12].hits, since[13].hits]).toEqual([[4, 4], [3]]);
        expect(since.flatMap(({ hits }) => hits)).toHaveLength(3);
        expect(cries).toEqual(['Ahhhhhhhhhh!', 'Choke!', 'Gulp!', 'Cough!']);
        expect(xp).toBeCloseTo(1);
    });
});
