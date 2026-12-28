import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { projectileLockOn } from '@engine/world/actor/util';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { showProjectile } from '@plugins/combat/core/projectiles';
import { waitsThere } from '@plugins/quests/waits-there';
import { BALL, SHED_KEY, Stage, goesFrom } from './stages';

/**
 * Nora T. Hagg, who walks up and down her garden and turns out whoever she sees there: witch.rs2 and her patrol in quest_ball's npc config. The
 * way through the garden runs beside her row, now behind a hedge and now behind plants that one is seen over.
 *
 * UNVERIFIED (CQ-114): how she sees, Lost City 377's: whoever is within three tiles and in her line of sight, unless a hedge stands right beside
 * them on her side. A film of somebody caught, or of somebody who is not, would settle it.
 */
const ROW = 3463;
const BEAT = [2930, 2921, 2912, 2904, 2912, 2921];
const SEES = 3;
const HEDGE = 1116;
const HEDGE_CORNER = 1117;

const OUTSIDE = new Position(2929, 3456, 0);
const CASTS = { id: 108, height: 92, delay: 0 };
/** So long however far off they are, which `lands` says. */
const FLIES = { id: 109, lands: 100, profile: { startHeight: 31, endHeight: 31, delay: 61, slope: 16, offset: 128, length: 0, step: 0 } };
const STRIKES = { id: 110, height: 124, delay: 100 };
/**
 * Heard by all about, the one from her and the other from the one she strikes, as the light does: OSRS 3270 t4090, by a looker-on, who is shown the
 * missile too.
 *
 * UNVERIFIED (CQ-114): that 2006 had the two, as Lost City has no sound here. A film of somebody caught would settle it.
 */
const CAST = 'rs:sound/curse_cast_and_fire';
const HIT = { sound: 'rs:sound/curse_hit', delay: 100 };
const HEARD_WITHIN = 10;

const isAt = (player: Player, id: number, x: number, y: number): boolean =>
    !!activeWorld.findObjectAtLocation(player, id, new Position(x, y, 0)).object;

/** Before the shed the hedge between them stands in her own row. */
const isHidden = (nora: Npc, player: Player): boolean => {
    const { x, y } = player.position;
    const dy = Math.sign(y - nora.position.y);
    if (dy === 0) {
        return isAt(player, HEDGE, x - Math.sign(x - nora.position.x), y);
    }
    return isAt(player, HEDGE, x, y - dy) || (dy > 0 && isAt(player, HEDGE_CORNER, x, y - dy));
};

const sees = (nora: Npc, player: Player): boolean => {
    const { x, y, level } = player.position;
    return (
        level === nora.position.level &&
        Math.max(Math.abs(x - nora.position.x), Math.abs(y - nora.position.y)) <= SEES &&
        !isDying(player) &&
        !player.lock.untouchable &&
        hasLineOfSight(nora.position, player.position, 1, 1, nora.instance) &&
        !isHidden(nora, player)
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
        const { instanceId } = nora.instance;
        activeWorld.playLocationSound(nora.position, instanceId, CAST, 1, HEARD_WITHIN, HEARD_WITHIN);
        activeWorld.playLocationSound(player.position, instanceId, HIT.sound, 1, HEARD_WITHIN, HEARD_WITHIN, HIT.delay);
        player.playGraphics(STRIKES);
        showProjectile(
            { from: nora.position, to: player.position, lockon: projectileLockOn(player), instanceId },
            FLIES.id,
            FLIES.lands,
            FLIES.profile,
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
