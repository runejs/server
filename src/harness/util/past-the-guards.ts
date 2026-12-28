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

/** The next step of the shortest way at a walk that no guard sees any of: from a tile, as they have their turn there at that clock; the same tile where it is to wait. */
const nextStep = ({ pathfinding }: Player, from: Position, to: Tile, clock: number): Position | undefined => {
    let front = new Map<string, { at: Position; first: Position | null }>([[keyOf(from), { at: from, first: null }]]);
    for (let tick = 0; tick < LONGEST; tick++) {
        // They have their turn before the player, who stands yet where the last tick left them
        const seen = sightsAt(clock + tick);
        const next: typeof front = new Map();
        for (const [key, { at, first }] of front) {
            if (seen.has(key)) {
                continue;
            }
            if (key === keyOf(to)) {
                return first ?? at;
            }
            for (const { dx, dy } of WAYS) {
                const step = new Position(at.x + dx, at.y + dy, at.level);
                if (!next.has(keyOf(step)) && ((dx === 0 && dy === 0) || pathfinding.canMoveTo(at, step))) {
                    next.set(keyOf(step), { at: step, first: first ?? step });
                }
            }
        }
        front = next;
    }
    return undefined;
};

/** How many ticks pass between a click on the ground and its step: found by a step to the side and back, where nobody looks. */
const stepsAfter = async (channel: PlayerChannel, time: Lockstep, player: () => Player): Promise<number> => {
    const stood = player().position.copy();
    const { dx, dy } = WAYS.find(
        way =>
            (way.dx === 0) !== (way.dy === 0) && player().pathfinding.canMoveTo(stood, new Position(stood.x + way.dx, stood.y + way.dy, 0)),
    )!;
    const goes = async (x: number, y: number): Promise<number> => {
        await channel.walkTo(x, y);
        for (let ticks = 1; ticks < 8; ticks++) {
            await time.advance(1);
            if (player().position.x === x && player().position.y === y) {
                return ticks;
            }
        }
        throw new Error(`A click on ${x},${y} moved nobody.`);
    };
    const there = await goes(stood.x + dx, stood.y + dy);
    await time.advance(2);
    const back = await goes(stood.x, stood.y);
    await time.advance(2);
    if (there !== back) {
        throw new Error(`One step came after ${there} ticks, and the next after ${back}.`);
    }
    return there;
};

/** Walks through the storeroom by clicks on the ground, a tile a tick, as somebody does who has the guards' rounds by heart. Begun where no guard looks. */
export const walksPastTheGuards = async (
    scene: Scene,
    channel: PlayerChannel,
    time: Lockstep,
    player: () => Player,
    to: Tile,
): Promise<number> => {
    player().settings.runEnabled = false;
    const late = (await stepsAfter(channel, time, player)) - 1;
    const ahead = aheadBy(scene);
    /** The steps clicked and not yet taken: where they stand once the one clicked now comes, is the last of them. */
    const clicked: Position[] = Array.from({ length: late }, () => player().position.copy());
    const trail: string[] = [];
    for (let ticks = 0; ticks < 2 * LONGEST; ticks++) {
        const { position } = player();
        if (keyOf(position) === keyOf(to)) {
            return ticks;
        }
        const from = clicked[clicked.length - 1] ?? position.copy();
        const step = nextStep(player(), from, to, scene.world.currentTick + ahead + late);
        trail.push(`${scene.world.currentTick + ahead}: at ${keyOf(position)}, to ${step ? keyOf(step) : 'nowhere'}`);
        if (!step) {
            throw new Error(`No way unseen, a click taking ${late + 1} ticks: ${trail.slice(-12).join('; ')}`);
        }
        if (keyOf(step) !== keyOf(from)) {
            await channel.walkTo(step.x, step.y);
        }
        clicked.push(step);
        await time.advance(1);
        const due = clicked.shift()!;
        if (keyOf(player().position) !== keyOf(due)) {
            throw new Error(
                `Out of step at ${keyOf(player().position)}, meant for ${keyOf(due)}, a click taking ${late + 1} ticks: ${trail.slice(-12).join('; ')}`,
            );
        }
    }
    throw new Error('Never got through.');
};
