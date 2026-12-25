import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { THROWN } from '@engine/config/projectile-profiles';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { fireProjectile, flightDistance, playerShotTicks } from '@plugins/combat/core/projectiles';
import { takeOne } from '@plugins/items/take-one';
import { STUNNED_GRAPHIC } from '@plugins/skills/thieving/thieving';
import { isInMaze } from './maze-run';
import { Seq, catchOut, setHazard } from './maze-traps';

/**
 * What walks about in the maze: the rogue guards, whom one gets past with flash powder, and the two blades that go round the square in
 * the north-east, to be hidden from in its alcoves (Jagex's Knowledge Base, article 1985, and its picture of a guard stunned). The throw
 * is on film (-HJRUMNkQnk, 22 May 2007, 2:54): a bag flies over, and the guard stands dazed while the player runs right by him. The
 * blades go against the clock, as the arrows on the OSRS wiki's map have it.
 *
 * UNVERIFIED (CW-96): how near is "too close" to a guard, from how far off the powder is thrown, how long he stands dazed (on film at
 * least four seconds), and his line. A film of one caught, or of a guard coming round, would settle them.
 */
const GUARDS = ['rs:rogue_guard', 'rs:rogue_guard:2268', 'rs:rogue_guard:2269'];
const TOO_CLOSE = 2;
const THROWN_FROM = 7;
const DAZED_FOR = 10;
const POWDER = 'rs:flash_powder';
const POWDER_FLIES = 408;
const Moves = { THROW: 385, STUNNED: 848, STRIKE: 390 };

const dazedUntil = new WeakMap<Npc, number>();
const isDazed = (guard: Npc): boolean => (dazedUntil.get(guard) ?? 0) > guard.tickQueue.currentTick;

const guardNear = (player: Player): Npc | undefined =>
    activeWorld
        // A square this wide about the player, and then those near enough in it
        .findNearbyNpcs(player.position, 2 * TOO_CLOSE + 2, player.instance.instanceId)
        .find(
            npc =>
                GUARDS.includes(npc.key) &&
                npc.position.level === player.position.level &&
                npc.position.withinInteractionDistance(player.position, TOO_CLOSE) &&
                !isDazed(npc) &&
                hasLineOfSight(npc.position, player.position, 1, 1, player.instance),
        );

setHazard('guards', player => {
    const guard = guardNear(player);
    if (!guard) {
        return undefined;
    }
    guard.face(player);
    guard.playAnimation(Moves.STRIKE);
    return catchOut(player, { player: Seq.SPIKED, sound: 'rs:sound/stunned', line: 'You have been spotted by a guard!' });
});

const throwPowder = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    if (!isInMaze(player) || !takeOne(player, POWDER)) {
        return;
    }
    const distance = flightDistance(player, npc);
    player.face(npc);
    player.playAnimation(Moves.THROW);
    // UNVERIFIED (MT-64), heard in no recording and on no film: flashpowder, rogue_spinblades_2 by Jagex's name for the sound alone.
    player.playSound('rs:sound/flashpowder');
    fireProjectile(player, npc, POWDER_FLIES, distance, THROWN);
    await activeWorld.ticks(playerShotTicks(THROWN, distance));
    if (!npc.exists) {
        return;
    }
    dazedUntil.set(npc, npc.tickQueue.currentTick + DAZED_FOR);
    npc.walkingQueue.clear();
    npc.playAnimation(Moves.STUNNED);
    npc.playGraphics(STUNNED_GRAPHIC);
    void npc.delayManager.applyStun(DAZED_FOR);
};

/** The square the blades go round, by its south-west corner and its length. */
const SQUARE = { x: 3044, y: 5090, side: 15 };
const BLADES = ['rs:spin_blades', 'rs:spin_blades:2273'];
const lastAt = new WeakMap<Npc, Position>();
const blades = new Set<Npc>();

/** The next tile against the clock: west along the top, south, east along the bottom, north. */
const onward = ({ x, y, level }: Position): Position => {
    const { x: west, y: south, side } = SQUARE;
    if (y === south + side && x > west) {
        return new Position(x - 1, y, level);
    }
    if (x === west && y > south) {
        return new Position(x, y - 1, level);
    }
    return y === south && x < west + side ? new Position(x + 1, y, level) : new Position(x, y + 1, level);
};

const goRound: npcInitActionHandler = ({ npc }) => {
    npc.markScripted();
    npc.movementRadius = 0;
    blades.add(npc);
    const roll = async (): Promise<void> => {
        while (npc.exists) {
            await npc.tickQueue.requestTicks({ ticks: 1 });
            lastAt.set(npc, npc.position.copy());
            const to = onward(npc.position);
            npc.walkingQueue.clear();
            npc.walkingQueue.valid = true;
            // Through the grill (7255 at 3044,5103) that shuts players out of the western side
            npc.walkingQueue.forced = true;
            npc.walkingQueue.add(to.x, to.y);
        }
    };
    // Gone from the world: it goes round no more
    roll()
        .catch(() => undefined)
        .finally(() => blades.delete(npc));
};

setHazard('moving-blades', (player, from) => {
    const { position } = player;
    // On the player's tile, or through them: each now where the other was
    const hit = [...blades].some(
        blade =>
            blade.instanceId === player.instance.instanceId &&
            blade.position.level === position.level &&
            (blade.position.equals(position) || (blade.position.equals(from) && !!lastAt.get(blade)?.equals(position))),
    );
    return hit
        ? catchOut(player, { player: Seq.SPIKED, sound: 'rs:sound/rogue_spinblades_2', line: 'You were hit by the spinning blades!' })
        : undefined;
});

const plugin: ContentPlugin = {
    pluginId: 'rs:rogues_maze_guards',
    hooks: [
        { type: 'item_on_npc', npcs: GUARDS, itemIds: POWDER, walkTo: true, approachRange: THROWN_FROM, handler: throwPowder },
        { type: 'npc_init', npcs: BLADES, handler: goRound },
    ],
};

export default plugin;
