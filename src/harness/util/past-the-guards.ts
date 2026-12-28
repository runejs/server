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

/** One moment of a way: where they stand, and the tiles before it as far back as the client still is. */
interface Moment {
    at: Position;
    /** The oldest is where the client believes them. */
    before: Position[];
    first: Position | null;
}
/** How long nobody may look at the tile they come to: time enough to click on what is there and be answered. */
const LEFT_ALONE = 6;

/**
 * Whether one click brings them from `at` onto this tile in a tick. The client plans the way from the tile it believes them on, so that a click on that
 * tile moves nobody, and one round a corner may go round the other corner first: the tile is beside it, or straight on.
 */
const isOneClickAway = ({ pathfinding }: Player, { at, before }: Omit<Moment, 'first'>, step: Position): boolean => {
    const legs = [...before, at, step];
    const [believed] = legs;
    if (keyOf(step) === keyOf(believed) || !pathfinding.canMoveTo(at, step)) {
        return false;
    }
    const isBeside = Math.max(Math.abs(step.x - believed.x), Math.abs(step.y - believed.y)) <= 1;
    return isBeside
        ? pathfinding.canMoveTo(believed, step)
        : legs.slice(1).every((leg, n) => leg.x - legs[n].x === step.x - at.x && leg.y - legs[n].y === step.y - at.y);
};

/**
 * The next step of the shortest way that no guard sees any of: from a tile, as they have their turn there at that clock; the same tile where it is to
 * wait.
 */
const nextStep = (player: Player, { at: from, before }: Omit<Moment, 'first'>, to: Tile, clock: number): Position | undefined => {
    const stateOf = (moment: Omit<Moment, 'first'>): string => [...moment.before, moment.at].map(keyOf).join(' ');
    const isLeftAlone = (since: number): boolean =>
        Array.from({ length: LEFT_ALONE }, (_, tick) => sightsAt(since + tick)).every(seen => !seen.has(keyOf(to)));
    let front = new Map<string, Moment>([[stateOf({ at: from, before }), { at: from, before, first: null }]]);
    for (let tick = 0; tick < LONGEST; tick++) {
        // They have their turn before the player, who stands yet where the last tick left them
        const seen = sightsAt(clock + tick);
        const next: typeof front = new Map();
        for (const { at, before, first } of front.values()) {
            if (seen.has(keyOf(at))) {
                continue;
            }
            if (keyOf(at) === keyOf(to) && isLeftAlone(clock + tick)) {
                return first ?? at;
            }
            for (const { dx, dy } of WAYS) {
                const step = new Position(at.x + dx, at.y + dy, at.level);
                const isWait = dx === 0 && dy === 0;
                if (!isWait && !isOneClickAway(player, { at, before }, step)) {
                    continue;
                }
                const moment = { at: step, before: [...before, at].slice(1), first: first ?? step };
                const state = stateOf(moment);
                if (!next.has(state)) {
                    next.set(state, moment);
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
        // Nothing clicked may still be on its way, or they would step off it again
        if (keyOf(position) === keyOf(to) && clicked.every(each => keyOf(each) === keyOf(to))) {
            return ticks;
        }
        const stood = [position.copy(), ...clicked];
        const from = stood[stood.length - 1];
        const step = nextStep(player(), { at: from, before: stood.slice(0, -1) }, to, scene.world.currentTick + ahead + late);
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
