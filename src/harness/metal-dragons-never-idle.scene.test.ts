import { Position } from '@engine/world/position';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * No metal dragon stands idle while somebody is in its range: from every distance it breathes at, and with something between that it cannot get past. One
 * that had made up its mind to come nearer and could not stood there for good, a safe spot against every bronze, iron and steel dragon.
 */
describe('a metal dragon with a player in its range', () => {
    const PLAYER = { x: 3222, y: 3218 };
    /** Four ticks between its attacks, and what a client a tick behind may add. */
    const LONGEST_REST = 5;
    const WATCHED = 80;

    let scene: Scene;
    let time: Lockstep;
    const me = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 3225 });
        scene.placePlayer({ at: PLAYER, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        ({ time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    /** The longest time it does nothing, from its first attack to the end. */
    const longestRest = async (key: string, distance: number) => {
        const dragon = await scene.world.spawnNpc(key, new Position(PLAYER.x + distance, PLAYER.y, 0), 'WEST', 0, null, { respawn: false });
        // It notices nobody by itself from further than three tiles; whoever has struck it, it fights from as far as it breathes
        expect(turnOn(dragon, me())).toBe(true);
        const acts: number[] = [];
        let last = 0;
        for (let tick = 0; tick < WATCHED; tick++) {
            me().skills.setLevel('hitpoints', 99);
            const { observations } = await time.advance(1);
            for (const seen of observations as Observation[]) {
                last = Math.max(last, Number(seen.tick));
                if (seen.type === 'npc.animation' && seen.index === dragon.worldIndex && Number(seen.animation) > 0) {
                    acts.push(Number(seen.tick));
                }
            }
        }
        dragon.despawn();
        await time.advance(3);
        const rests = acts.slice(1).map((tick, at) => tick - acts[at]);
        return { attacks: acts.length, rest: Math.max(...rests, last - (acts.at(-1) ?? 0)) };
    };

    // From 3225 on the way west is barred to it there, a tile short of the player
    it.each(
        [1, 2, 3, 4, 5, 6, 7, 8].flatMap(distance =>
            ['rs:bronze_dragon', 'rs:iron_dragon', 'rs:steel_dragon'].map(key => [key, distance] as const),
        ),
    )(
        '%s, %i tiles off',
        async (key, distance) => {
            const { attacks, rest } = await longestRest(key, distance);
            expect(attacks).toBeGreaterThan(WATCHED / LONGEST_REST - 3);
            expect(rest).toBeLessThanOrEqual(LONGEST_REST);
        },
        120_000,
    );
});
