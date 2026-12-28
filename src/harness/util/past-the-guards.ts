import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { ROUND_GUARDS, onRound, seenFrom } from '@plugins/world/trollheim/storeroom-rounds';
import type { PlayerChannel } from '../player';
import type { Scene } from '../scene';
import type { Lockstep } from '../time';

type Tile = { x: number; y: number };
const keyOf = ({ x, y }: Tile): string => `${x},${y}`;

const LONGEST = 80;
const WAYS = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dy => ({ dx, dy })));

/** How far ahead of the world's clock the guards go theirs. */
const aheadBy = (scene: Scene): number => {
    const guards = ROUND_GUARDS.map(key => scene.world.npcList.find(npc => npc?.key === key)!);
    const ahead = [-1, 0, 1].find(by =>
        guards.every(({ key, position }) => keyOf(onRound(key, scene.world.currentTick + by)) === keyOf(position)),
    );
    if (ahead === undefined) {
        throw new Error('The guards are not on their rounds.');
    }
    return ahead;
};

const sightsAt = (clock: number): Set<string> => new Set(ROUND_GUARDS.flatMap(guard => seenFrom(guard, clock).map(keyOf)));

/** The next step of the shortest way at a walk that no guard sees any of, where they stand to begin with not counted; themselves where it is to wait. */
const nextStep = ({ position, pathfinding }: Player, to: Tile, clock: number): Tile => {
    let front = new Map<string, { at: Position; first: Tile | null }>([[keyOf(position), { at: position.copy(), first: null }]]);
    for (let tick = 0; tick < LONGEST; tick++) {
        // They have their turn before the player, who stands yet where the last tick left them
        const seen = sightsAt(clock + tick);
        const next: typeof front = new Map();
        for (const [key, { at, first }] of front) {
            if (seen.has(key)) {
                continue;
            }
            if (key === keyOf(to)) {
                return first ?? to;
            }
            for (const { dx, dy } of WAYS) {
                const step = new Position(at.x + dx, at.y + dy, at.level);
                if ((dx === 0 && dy === 0) || pathfinding.canMoveTo(at, step)) {
                    const has = next.has(keyOf(step));
                    has || next.set(keyOf(step), { at: step, first: first ?? { x: step.x, y: step.y } });
                }
            }
        }
        front = next;
    }
    throw new Error(`No way unseen from ${keyOf(position)} to ${keyOf(to)}.`);
};

/** Walks through the storeroom by clicks on the ground, a tile a tick, as somebody does who has the guards' rounds by heart. */
export const walksPastTheGuards = async (
    scene: Scene,
    channel: PlayerChannel,
    time: Lockstep,
    player: () => Player,
    to: Tile,
): Promise<number> => {
    const ahead = aheadBy(scene);
    player().settings.runEnabled = false;
    for (let ticks = 0; ticks < 2 * LONGEST; ticks++) {
        const { x, y } = player().position;
        if (x === to.x && y === to.y) {
            return ticks;
        }
        // The guards' next turn is the one that comes with the step
        const step = nextStep(player(), to, scene.world.currentTick + ahead);
        if (step.x !== x || step.y !== y) {
            await channel.walkTo(step.x, step.y);
        }
        await time.advance(1);
    }
    throw new Error('Never got through.');
};
