import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Running up to Camelot's big staircase climbs it no sooner than walking does. In 2004Scape's engine a player
 * cannot use scenery on a tick they took a step, run or walk alike (Player.tryInteract's allowOpScenery), so the
 * staircase (1725, whose script has no arrive delay of its own) is climbed the tick after the player reaches its
 * foot: the client shows them there for one tick, however they got there. Tried from three and four tiles off, so
 * that a runner's last tick is a single step one way and a double step the other.
 */
describe('running up to Camelot’s big staircase', () => {
    const STAIRS = { id: 1725, x: 2750, y: 3510 };
    const FOOT = { x: 2751, y: 3509 };

    type Climb = { ticksShownAtFoot: number; ticksToClimb: number };
    const results: Record<string, Climb> = {};

    const run = (runEnabled: boolean) => {
        let scene: Scene;
        let player: PlayerChannel;
        let time: Lockstep;

        const climbFrom = async (tilesSouth: number): Promise<Climb> => {
            scene.world.findPlayer(scene.username)!.teleport(new Position(FOOT.x, FOOT.y - tilesSouth, 0));
            await time.advance(3);
            const stairs = (await player.look(12)).entities.find(
                e => e.type === 'object' && e.id === STAIRS.id && e.at.x === STAIRS.x && e.at.y === STAIRS.y,
            );
            if (!stairs) {
                throw new Error('No staircase in view.');
            }
            await player.click(stairs.ref, 'Climb-up');
            let ticksShownAtFoot = 0;
            for (let tick = 1; tick <= 20; tick++) {
                await time.advance(1);
                const { self } = await player.look(0);
                if (self.level !== 0) {
                    return { ticksShownAtFoot, ticksToClimb: tick };
                }
                if (self.position.x === FOOT.x && self.position.y === FOOT.y) {
                    ticksShownAtFoot++;
                }
            }
            return { ticksShownAtFoot, ticksToClimb: -1 };
        };

        beforeAll(async () => {
            scene = await Scene.create({ seed: 38 });
            scene.placePlayer({ at: { x: FOOT.x, y: FOOT.y - 4 }, settings: { runEnabled } });
            ({ player, time } = await scene.begin());
            const way = runEnabled ? 'running' : 'walking';
            results[`${way} 4`] = await climbFrom(4);
            results[`${way} 3`] = await climbFrom(3);
        });

        afterAll(async () => {
            await scene.destroy();
        });
    };

    describe('walking', () => {
        run(false);

        it('shows the player at the foot for one tick before the climb, from three tiles off and from four', () => {
            expect(results['walking 3'].ticksShownAtFoot).toBe(1);
            expect(results['walking 4'].ticksShownAtFoot).toBe(1);
        });
    });

    describe('running', () => {
        run(true);

        it('shows the player at the foot for one tick before the climb, as walking does, from three tiles off and from four', () => {
            expect(results['running 3'].ticksShownAtFoot).toBe(1);
            expect(results['running 4'].ticksShownAtFoot).toBe(1);
        });

        it('gets there sooner than walking, by the steps it saves and no more', () => {
            // Four tiles: two run ticks against four walk ticks; three: two against three
            expect(results['walking 4'].ticksToClimb - results['running 4'].ticksToClimb).toBe(2);
            expect(results['walking 3'].ticksToClimb - results['running 3'].ticksToClimb).toBe(1);
        });
    });
});
