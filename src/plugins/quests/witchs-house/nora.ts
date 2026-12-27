import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { projectileLockOn } from '@engine/world/actor/util';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { waitsThere } from '@plugins/quests/waits-there';
import { BALL, SHED_KEY, Stage, goesFrom } from './stages';

/**
 * Nora T. Hagg, who walks up and down her garden and turns out whoever she sees there: witch.rs2 and her patrol in quest_ball's npc config.
 *
 * UNVERIFIED (CQ-114): how she sees. Lost City 377: whoever is within three tiles and in her line of sight, unless a hedge stands right beside
 * them on her side; which leaves out whoever stands in the very row she walks. That is taken for a slip here: she sees them. A film of
 * somebody caught, or of somebody who is not, would settle it.
 */
const ROW = 3463;
const BEAT = [2930, 2921, 2912, 2904, 2912, 2921];
const SEES = 3;
const HEDGES = [1116, 1117];

const OUTSIDE = new Position(2929, 3456, 0);
const CASTS = { id: 108, height: 92, delay: 0 };
const FLIES = { id: 109, height: 31, sets: 61, lands: 100, slope: 16, offset: 128 };
const STRIKES = { id: 110, height: 124, delay: 100 };
const CURSE = 'rs:sound/curse_all';

const hasHedge = (player: Player, x: number, y: number): boolean =>
    HEDGES.some(id => !!activeWorld.findObjectAtLocation(player, id, new Position(x, y, 0)).object);

const sees = (nora: Npc, player: Player): boolean => {
    const { x, y, level } = player.position;
    const dy = Math.sign(y - nora.position.y);
    return (
        level === nora.position.level &&
        Math.max(Math.abs(x - nora.position.x), Math.abs(y - nora.position.y)) <= SEES &&
        !isDying(player) &&
        !player.lock.untouchable &&
        hasLineOfSight(nora.position, player.position, 1, 1, nora.instance) &&
        (dy === 0 || !hasHedge(player, x, y - dy))
    );
};

const takesAll = (player: Player, key: string): void => {
    while (player.inventory.has(key)) {
        if (player.removeFirstItem(key) === -1) {
            return;
        }
    }
};

/** Whoever she has seen is held where they stand, and put out of the garden without what they came for. */
const turnsOut = async (nora: Npc, player: Player): Promise<void> => {
    player.interrupt('interaction');
    player.interfaceState.closeAllSlots();
    player.walkingQueue.clear();
    const hold = player.lock.hold('cutscene');
    try {
        nora.face(player);
        nora.say('Stop! Thief!');
        if (!(await waitsThere(player, 1))) {
            return;
        }
        nora.say('Klarata... Sepptento... Valkan!');
        nora.playGraphics(CASTS);
        player.playSound(CURSE);
        player.playGraphics(STRIKES);
        const { height, sets, lands, slope, offset, id } = FLIES;
        const [dx, dy] = [player.position.x - nora.position.x, player.position.y - nora.position.y];
        player.outgoingPackets.sendProjectile(
            nora.position,
            dx,
            dy,
            id,
            height,
            height,
            lands,
            projectileLockOn(player),
            sets,
            slope,
            offset,
        );
        if (!(await waitsThere(player, 3))) {
            return;
        }
        goesFrom(player, Stage.unlockedBackDoor, Stage.started);
        takesAll(player, SHED_KEY);
        takesAll(player, BALL);
        player.teleport(OUTSIDE.copy());
    } finally {
        hold.release();
        nora.face(null);
    }
};

/** A tile a tick along her row, and round again at its ends. */
const walksOn = (nora: Npc, towards: number): number => {
    const aim = nora.position.x === BEAT[towards] ? (towards + 1) % BEAT.length : towards;
    const { x, y } = nora.position;
    nora.walkingQueue.clear();
    nora.walkingQueue.valid = true;
    nora.walkingQueue.add(x + Math.sign(BEAT[aim] - x), y + Math.sign(ROW - y));
    return aim;
};

export const keepsWatch: npcInitActionHandler = ({ npc: nora }) => {
    const run = async (): Promise<void> => {
        nora.haltRandomMovement();
        let towards = 0;
        while (nora.exists) {
            try {
                await nora.tickQueue.requestTicks({ ticks: 1, pausable: true });
            } catch {
                return;
            }
            const [thief] = activeWorld
                .findNearbyPlayers(nora.position, SEES * 2 + 1, nora.instance.instanceId)
                .filter(player => sees(nora, player));
            if (thief) {
                nora.walkingQueue.clear();
                await turnsOut(nora, thief);
            } else {
                towards = walksOn(nora, towards);
            }
        }
    };
    void run();
};
