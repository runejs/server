import { SeededRandomSource } from '@engine/util/rng';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { shortcutUser } from './util/use-shortcut';

/**
 * The stepping stones and logs over rivers, held to OSRS's recordings of them tick by tick: the four stones by the
 * Champions' Guild and those by Shilo Village (r230 #355), the log north of the Sinclair Mansion (r230 #359) and East
 * Ardougne's (cap1444, cap787). Ticks count from the line that starts each.
 */

type Tile = [number, number];

/** Agility's number in the client. */
const AGILITY = 16;

describe('the river crossings as recorded', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let user: ReturnType<typeof shortcutUser>;
    const self = () => scene.world.findPlayer(scene.username)!;

    const ATTEMPT_STONE = 'You attempt to balance on the stepping stone.';
    const JUMPED = 'You manage to make the jump.';
    const ATTEMPT_LOG = 'You attempt to walk across the slippery log.';
    const ACROSS = 'You make it across the log without any problems.';

    /** Uses the object from where the player stands: what the client saw and the XP paid, by tick from the first line. */
    const timeline = async (objectId: number, at: Tile, option: string, ticks = 12) => {
        await user.use(objectId, at, option);
        const before = Math.floor(self().skills.agility.exp);
        const seen: Observation[][] = [];
        for (let i = 0; i < ticks; i++) {
            seen.push((await time.advance(1)).observations);
        }
        const all = (type: string, value: (o: Observation) => unknown) =>
            seen.flatMap((observations, i) => observations.filter(o => o.type === type).map(o => [i, value(o)] as [number, unknown]));
        const messages = all('message.ReceiveChatboxMessage', o => o.message).filter(([, text]) => !String(text).includes('music track'));
        const start = messages[0]?.[0] ?? 0;
        const since = (events: [number, unknown][]) => events.map(([i, what]) => [i - start, what]);
        return {
            messages: since(messages),
            moves: since(all('self.moved', o => [(o.to as { x: number }).x, (o.to as { y: number }).y])),
            animations: since(all('self.animation', o => o.id).filter(([, seq]) => Number(seq) > 0)),
            sounds: since(all('message.PlaySound', o => [o.soundId, o.volume, o.delay])),
            xp: since(
                all('message.UpdateSkill', o => (o.skillId === AGILITY ? Number(o.skillExperience) - before : 0)).filter(([, xp]) => xp),
            ),
        };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        scene.placePlayer({ at: { x: 3156, y: 3363 }, skills: { agility: 60, hitpoints: 60 } });
        ({ player, time } = await scene.begin());
        user = shortcutUser(scene, player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const stone = (to: Tile, soundDelay: number) => ({
        messages: [
            [0, ATTEMPT_STONE],
            [2, JUMPED],
        ],
        moves: [[0, to]],
        animations: [[0, 769]],
        sounds: [[0, [2461, 1, soundDelay]]],
        xp: [[2, 3]],
    });

    it.each([
        ['west', [3156, 3363], [3154, 3363], [3153, 3152, 3151, 3150], [3149, 3363]],
        ['east', [3147, 3363], [3149, 3363], [3150, 3151, 3152, 3153], [3154, 3363]],
    ] as [string, Tile, Tile, number[], Tile][])(
        "leaps the four stones by the Champions' Guild %s, a click and 3 XP each, and walks off the last",
        async (_, from, bank, stones, shore) => {
            await user.put(from);
            const first = await timeline(9315, [stones[0], 3363], 'Jump-onto');
            // The walk up, and the leap the tick after arriving at the bank's edge
            expect(first.moves.at(-2)).toEqual([-1, bank]);
            expect({ ...first, moves: first.moves.slice(-1) }).toEqual(stone([stones[0], 3363], 59));
            for (const x of stones.slice(1)) {
                expect(await timeline(9315, [x, 3363], 'Jump-onto', 6)).toEqual(stone([x, 3363], 59));
            }
            await player.walkTo(...shore);
            await time.advance(3);
            expect(user.where()).toBe(`${shore[0]},${shore[1]},0`);
        },
        60_000,
    );

    it('tells a player on a stone that they are on it already', async () => {
        await user.put([3154, 3363]);
        await timeline(9315, [3153, 3363], 'Jump-onto', 6);
        const again = await timeline(9315, [3153, 3363], 'Jump-onto', 4);
        expect(again).toEqual({ messages: [[0, "You're already standing there."]], moves: [], animations: [], sounds: [], xp: [] });
    });

    it('leaps a stone by Shilo Village, its sound sooner', async () => {
        await user.put([2925, 2947]);
        // These can be fallen from: the lowest roll keeps the player on their feet
        const roll = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0);
        try {
            expect(await timeline(2335, [2925, 2948], 'Cross', 6)).toEqual(stone([2925, 2948], 30));
        } finally {
            roll.mockRestore();
        }
    });

    it.each([
        ['north of the Sinclair Mansion, north', 9324, [2722, 3593], [2722, 3591], [2722, 3592], [2722, 3594], [2722, 3596]],
        ['north of the Sinclair Mansion, south', 9322, [2722, 3595], [2722, 3597], [2722, 3596], [2722, 3594], [2722, 3592]],
        ['of East Ardougne, east', 9328, [2599, 3336], [2597, 3336], [2598, 3336], [2600, 3336], [2602, 3336]],
        ['of East Ardougne, west', 9330, [2601, 3336], [2603, 3336], [2602, 3336], [2600, 3336], [2598, 3336]],
    ] as [string, number, Tile, Tile, Tile, Tile, Tile][])(
        'walks the log %s, in two runs of two tiles, for 4 XP',
        async (_, id, at, from, near, middle, far) => {
            await user.put(from);
            // These can be fallen off too: the lowest roll again
            const roll = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0);
            const walked = await timeline(id, at, 'Walk-across').finally(() => roll.mockRestore());
            expect(walked).toEqual({
                messages: [
                    [0, ATTEMPT_LOG],
                    [1, ACROSS],
                ],
                // Two ticks from arriving to setting off
                moves: [
                    [-2, near],
                    [0, middle],
                    [1, far],
                ],
                animations: [],
                sounds: [
                    [0, [2470, 2, 0]],
                    [1, [2470, 2, 0]],
                ],
                xp: [[4, 4]],
            });
        },
        60_000,
    );
});
