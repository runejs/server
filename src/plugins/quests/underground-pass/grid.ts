import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { isDying } from '@plugins/combat/core/combat-state';
import { showStage } from '@plugins/objects/staged-object';
import { CLIMB, hurt, onObstacle, pDelay, walkOverTo } from '@plugins/skills/agility/obstacles';
import { comesTo } from './held';
import { animatesObject, notes, notesOf } from './stages';

/**
 * The grid before the portcullis: upass_grid.rs2. Its way is each player's own and stays so ("It's different for every person", the wiki's guide of
 * 26 October 2006, which tells one to remember it): one pair of rows bears in each of three columns, and everywhere else one falls.
 *
 * UNVERIFIED (CB-124): how the way is drawn, that neighbouring columns differ by one pair at most, and where the columns overlap: Lost City's, "based
 * off old videos". A film of 2006 or 2007 of somebody trying each tile would settle it.
 */
export const GRID: Area = { x: 2467, y: 9673, w: 10, h: 10, level: 0 };
/** From the east, as one comes to them. */
const COLUMNS = [
    { x: 2473, w: 6 },
    { x: 2469, w: 6 },
    { x: 2467, w: 4 },
];
const PAIRS = 5;

export const drawsGrid = (player: Player): void => {
    const first = randomBetween(1, PAIRS);
    const nextTo = (pair: number): number => randomBetween(Math.max(pair - 1, 1), Math.min(pair + 1, PAIRS));
    const second = nextTo(first);
    notes(player, { grid: [first, second, nextTo(second)] });
};

export const bears = (grid: readonly number[], { x, y }: { x: number; y: number }): boolean =>
    COLUMNS.some((column, n) => x >= column.x && x < column.x + column.w && Math.floor((y - GRID.y) / 2) + 1 === grid[n]);

const PIT = { x: 2395, y: 9559 };
const STUMBLES = 764;
const ON_THE_SPIKES = 836;
const SPIKES_HURT = 15;
const fallsOnSpikes = (player: Player): Promise<void> =>
    onObstacle(player, async () => {
        player.interfaceState.closeAllSlots();
        player.walkingQueue.clear();
        await pDelay(0);
        player.sendMessage("It's a trap!");
        player.playAnimation(STUMBLES);
        await pDelay(0);
        player.sendMessage('You fall onto the spikes.');
        player.teleport(new Position(PIT.x + randomBetween(0, 1), PIT.y + randomBetween(0, 1), 0));
        player.playAnimation(ON_THE_SPIKES);
        await pDelay(0);
        player.playAnimation(null);
        player.overhead('Ouch!');
        hurt(player, SPIKES_HURT);
    });

/** Tick by tick, on the tile where one stands when it is over: whoever runs is asked on every other one, as in Lost City. */
export const crossesGrid = async ({ player }: { player: Player }): Promise<void> => {
    if (!notesOf(player).grid) {
        drawsGrid(player);
    }
    while (player.inWorld && !isDying(player) && areaContains(GRID, player.position)) {
        if (!player.lock.has('cutscene') && !bears(notesOf(player).grid!, player.position)) {
            await fallsOnSpikes(player);
            return;
        }
        await activeWorld.ticks(1);
    }
};

const OUT_OF_PIT = new Position(2477, 9677, 0);
export const climbsFromSpikes = ({ player }: ObjectInteractionAction): Promise<void> =>
    onObstacle(player, async () => {
        await pDelay(0);
        player.playAnimation(CLIMB);
        await pDelay(0);
        player.sendMessage('You crawl out of the pit.');
        player.teleport(OUT_OF_PIT.copy());
    });

const LEVER_DOWN = 3242;
const PORTCULLIS = { id: 3303, x: 2465, ys: [9674, 9676, 9678, 9680], opens: 455, closes: 454 };
const moves = (player: Player, animation: number): void =>
    PORTCULLIS.ys.forEach(y => animatesObject(player, animation, PORTCULLIS.id, PORTCULLIS.x, y));
/** Through the first of the four and on to the other side. */
const THROUGH = [
    [2466, 9675],
    [2464, 9676],
    [2464, 9677],
] as const;
const BEYOND = new Position(2464, 9677, 0);
export const pullsPortcullisLever = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    comesTo(player, BEYOND, async () => {
        player.sendMessage('You pull the lever...');
        player.playSound('rs:sound/lever');
        void showStage(player.instance, object, LEVER_DOWN, standsFor(15));
        await pDelay(1);
        player.sendMessage('The portcullis opens.');
        moves(player, PORTCULLIS.opens);
        for (const [x, y] of THROUGH) {
            await walkOverTo(player, new Position(x, y, 0));
        }
        player.sendMessage('The portcullis closes.');
        moves(player, PORTCULLIS.closes);
    });
