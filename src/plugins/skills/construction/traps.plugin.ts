import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { schedule } from '@engine/world/task';
import { isDying } from '@plugins/combat/core/combat-state';
import { drainCurrentStat } from '@plugins/combat/core/effects';
import { dealDamage } from '@plugins/combat/core/hits';
import { isFree } from '@plugins/combat/core/squares';
import type { LandscapeObject } from '@runejs/filestore';
import { Glide } from '../agility/obstacles';
import { watchDungeons } from './dungeon';
import { type Home, homeOf } from './home';
import { type OwnedRoom, kindOf, planeOf } from './owned-house';
import { HEARD, fall, isInCage } from './pitfall';
import type { Spot } from './rooms';
import { AVOIDED_OF_256, SKID, TRAPS, type Trap, type TrapKind } from './traps';

/**
 * The traps in the floor of a dungeon while challenge mode is on: whoever is on one as a tick ends has it spring or avoids it in the next, the house's owner
 * too. One who runs over it without ending a step there is by it (the OSRS wiki). Nothing is said of either (OSRS, rsprox 2885).
 *
 * UNVERIFIED (MF-165): that a guest is told nothing either, and where one comes down whose house has no oubliette: at the dungeon's stairs, for "put in the
 * Oubliette or current dungeon if an Oubliette is not present" (Jagex's manual, article 2574). A film of 2006-07 of either would settle it.
 */
interface Laid {
    home: Home;
    room: OwnedRoom;
    spot: Spot;
    kind: TrapKind;
    tile: LandscapeObject;
}
const isTrap = (key: string | undefined): key is TrapKind => !!key && key in TRAPS;

const trapUnder = (home: Home, { position }: Player): Laid | undefined => {
    const room = home.roomOf(position);
    if (!room || !kindOf(room).below) {
        return undefined;
    }
    for (const tile of home.hotspotsIn(room)) {
        const spot = kindOf(room).spots.find(({ hotspots }) => hotspots.includes(tile.objectId));
        const kind = spot && room.pieces[spot.key];
        if (tile.x === position.x && tile.y === position.y && spot && isTrap(kind)) {
            return { home, room, spot, kind, tile };
        }
    }
    return undefined;
};

const at = ({ x, y, level }: LandscapeObject): Position => new Position(x, y, level);

const heard = ({ home, tile }: Laid, sound: Trap['avoided']['sound']): void =>
    activeWorld.playLocationSound(at(tile), home.instance.instanceId, sound, 1, HEARD);

/** The marbles, out of the wall across the tile, or from the trap's other tile where it has one. */
const MARBLES = { flight: 620, landed: 621, cycles: 19 };
const SEEN_FROM = 32;
const rollMarbles = ({ home, room, spot, tile }: Laid): void => {
    const other = home.hotspotsIn(room).find(({ objectId, x, y }) => spot.hotspots.includes(objectId) && (x !== tile.x || y !== tile.y));
    const from = other
        ? at(other)
        : room.turn % 2
          ? new Position(tile.x, tile.y + 1, tile.level)
          : new Position(tile.x + 1, tile.y, tile.level);
    for (const viewer of activeWorld.findNearbyPlayers(from, SEEN_FROM, home.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(from, tile.x - from.x, tile.y - from.y, MARBLES.flight, 0, 0, MARBLES.cycles, 0, 0, 1, 0);
    }
    home.instance.playGraphic(at(tile), MARBLES.landed, 0, MARBLES.cycles);
};

/** deserttreasure_pitfall. */
const HOLE = 6521;
const HOLE_TICKS = 7;
const openHole = ({ home, room, spot, tile }: Laid): void => {
    const standing = home.standingOn(tile);
    if (standing && standing.objectId !== HOLE) {
        home.swap(standing, HOLE);
        void schedule(HOLE_TICKS).then(() => home.showSpot(room, spot));
    }
};

/** human_spike_trap_miss: aside to the one side of the trap or the other, facing it, over a tick. */
const LEAPS = { gesture: 3627, cycles: 30 };
const leapAside = (player: Player, { room, tile }: Laid): void => {
    const [dx, dy] = room.turn % 2 ? [1, 0] : [0, 1];
    const sides = [1, -1]
        .map(way => ({ to: new Position(tile.x + way * dx, tile.y + way * dy, tile.level), way }))
        .filter(({ to }) => isFree(player, to));
    const side = sides[randomBetween(0, sides.length - 1)];
    player.playAnimation(LEAPS.gesture);
    if (side) {
        const [ahead, behind] = dx ? [Glide.EAST, Glide.WEST] : [Glide.NORTH, Glide.SOUTH];
        player.walkingQueue.clear();
        player.exactMove(side.to, LEAPS.cycles, side.way > 0 ? behind : ahead, true);
    }
};

/**
 * human_plant_trap_hit_start, _loop and _end, and poh_plant_trap's pictures of the same (OSRS, rsprox 2885, five times): in the eighth tick the movement
 * is ended, and a click made before that is lost: whoever clicked four times in it took their first step in the ninth (ticks 5050 to 5059).
 *
 * UNVERIFIED (MF-176): that it is always four of the loop. Once of the five it was six (tick 2342), free at ten and tried again at fourteen; what makes it so is not to be
 * seen there. More recordings of somebody caught would settle it.
 */
const VINE = { holds: 3636, held: 619, times: 4, ends: 3635, withers: 618, letsGoIn: 8 };
const entangle = async (player: Player, set: Laid): Promise<void> => {
    const { home } = set;
    void player.delayManager.applyDelay(VINE.letsGoIn + 1);
    const show = (gesture: number, id: number): void => {
        player.playAnimation(gesture);
        player.playGraphics({ id, delay: 0, height: 0 });
    };
    for (let time = 0; time < VINE.times; time++) {
        await activeWorld.ticks(1);
        if (homeOf(player) !== home) {
            return;
        }
        show(VINE.holds, VINE.held);
    }
    await activeWorld.ticks(1);
    if (homeOf(player) !== home) {
        return;
    }
    show(VINE.ends, VINE.withers);
    heard(set, TRAPS.tangle_vine.avoided.sound);
    await activeWorld.ticks(VINE.letsGoIn - VINE.times - 1);
    if (homeOf(player) === home) {
        player.stopAnimation();
    }
};

/** Where a teleport trap has one come down: in an oubliette's cage, the dearest's or else the last one's that was built, or by the stairs of the dungeon. */
const landingOf = (player: Player, home: Home): Position | undefined => {
    const oubliettes = home.house.rooms.filter(({ kind }) => kind === 'oubliette');
    const stairs = home.house.rooms.filter(({ kind }) => kind === 'dungeon_stairs');
    const worth = (room: OwnedRoom): number =>
        kindOf(room).spots.reduce(
            (sum, { key, pieces }) => sum + (pieces.find(piece => piece.key === room.pieces[key])?.materials['rs:coins'] ?? 0),
            0,
        );
    const oubliette = oubliettes.reduce<OwnedRoom | undefined>(
        (best, room) => (best && worth(best) > worth(room) ? best : room),
        undefined,
    );
    const room = oubliette ?? stairs[0] ?? home.roomOf(player.position);
    if (!room) {
        return undefined;
    }
    const { x, y } = home.cornerOf(room);
    const ROOM = 8;
    const tiles = Array.from(
        { length: ROOM * ROOM },
        (_, i) => new Position(x + (i % ROOM), y + Math.floor(i / ROOM), planeOf(room)),
    ).filter(tile => isFree(player, tile) && (!oubliette || isInCage(home, room, tile)));
    return tiles[randomBetween(0, tiles.length - 1)];
};
const TELEPORT = { down: 4, lies: 1 };

const spring = (player: Player, set: Laid): void => {
    const { picture, sprung, hits } = TRAPS[set.kind];
    player.walkingQueue.clear();
    if (set.kind === 'teleport_trap') {
        const lands = landingOf(player, set.home);
        openHole(set);
        if (lands) {
            void fall(player, lands, TELEPORT.down, TELEPORT.lies);
        }
        return;
    }
    player.playAnimation(sprung.gesture);
    if (sprung.sound) {
        heard(set, sprung.sound);
    }
    if (picture !== undefined) {
        player.playGraphics({ id: picture, delay: 0, height: 0 });
    }
    if (hits) {
        dealDamage(player, { damage: randomBetween(...hits), delay: 1 });
    } else if (set.kind === 'marble_trap') {
        rollMarbles(set);
        drainCurrentStat(player, 'agility', SKID.constant, SKID.percent);
    } else {
        void entangle(player, set);
    }
};

const avoid = (player: Player, set: Laid): void => {
    const { picture, avoided } = TRAPS[set.kind];
    if (picture !== undefined) {
        set.home.instance.playGraphic(at(set.tile), picture);
    } else if (set.kind === 'marble_trap') {
        rollMarbles(set);
    } else {
        openHole(set);
    }
    heard(set, avoided.sound);
    player.skills.addExp('agility', avoided.xp);
    leapAside(player, set);
};

/** The tick each player may be tried again. */
const due = new WeakMap<Player, number>();

watchDungeons({
    tick: home => {
        for (const player of home.instance.players.values()) {
            const set = trapUnder(home, player);
            const now = activeWorld.currentTick;
            if (!set || isDying(player) || player.lock.locked || now < (due.get(player) ?? 0)) {
                continue;
            }
            const { again, sprung } = TRAPS[set.kind];
            const avoids = statRandom(player.skills.getLevel('agility'), ...AVOIDED_OF_256);
            due.set(player, now + (avoids ? again : (sprung.again ?? again)));
            (avoids ? avoid : spring)(player, set);
        }
    },
});

export default { pluginId: 'rs:house_traps', hooks: [] } satisfies ContentPlugin;
