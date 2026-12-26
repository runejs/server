import type { AreaEnterAction } from '@engine/action/pipe/area-enter.action';
import { rollBetween, streamOf } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import type { LandscapeObject } from '@runejs/filestore';
import { Glide, glide, hurt, keepsFooting, onObstacle, pDelay, walkOverTo } from './obstacles';

/**
 * The traps of Brimhaven's Agility Arena, as Lost City's 377 scripts spring them (agilityarena_zones.rs2,
 * agilityarena_clerk.rs2): floor spikes, pressure pads that bring the roof down, spinning saw blades and poison darts,
 * each dodged (for XP) or taken (5% of hitpoints and 2) by the player's Agility; and, on the clerk's clock, the timed
 * blades that rise every 7 ticks and the plank bridges that change every 98.
 */

/** Trap animations, spot animations and sounds (377's; the same numbers in the 435 cache). */
const Seq = { SPIKED_BACK: 1114, DIVE: 1115, SPIKES: 1111, ROOF_HIT: 1125, SAW_TWIST: 1107, DART_DUCK: 1110, STUMBLE_BACK: 846 };
const ROOF_COLLAPSE = 271;
const DART = 270;
const TrapSound = {
    FLOOR_SPIKES: 1383,
    FLOOR_SPIKES_AVOID: 1381,
    ROOF_COLLAPSE: 1384,
    ROOF_COLLAPSE2: 1387,
    COLLAPSE_AVOID: 1379,
    // UNVERIFIED (MT-64), heard in no recording and on no film: blade_hit, dart_fire_hit, roof_collapse2 by Lost City 377 alone.
    BLADE_HIT: 1376,
    LAND_FLAT: 2469,
    DART_HIT: 1382,
    DART_AVOID: 1378,
    SAW_RISE: 1386,
    SLICED: 1393,
    BLADE_SWING: 1377,
};
const FLOOR_SPIKES = 3582;
const PRESSURE_PAD = 3585;
const SAW_BLADES = 3580;
const TIMED_BLADE = 3567;
const PLANKS = [3573, 3574, 3575];
const BROKEN_PLANK = 3576;
/** 377's stat_advance for a trap dodged. */
const XP = { spikes: 24, pressurePad: 26, sawBlades: 28, darts: 30 };
const ARENA_LEVEL = 3;

const tile = (x: number, y: number) => new Position(x, y, ARENA_LEVEL);
const trapDamage = (player: Player): number => Math.floor((player.skills.getLevel('hitpoints') * 5) / 100) + 2;
const objectAt = (player: Player, objectId: number, at: Position): LandscapeObject | null =>
    activeWorld.findObjectAtLocation(player, objectId, at).object;
const directionOf = (dx: number, dy: number): number => (dy > 0 ? Glide.NORTH : dy < 0 ? Glide.SOUTH : dx > 0 ? Glide.EAST : Glide.WEST);

// UNVERIFIED (CW-9): how likely each trap is to fail (every dodges below) is Lost City 377's, unsourced;
// Lost City 289's chances differ (the rope swing 100/310 there, 225/285 here). OSRS has changed its own since, so only a
// source of 2005-07 would settle it.
/** Whether the player's Agility gets them past a trap: a level below which it always springs, then a roll. */
const dodges = (player: Player, minimum: number, low: number, high: number): boolean => {
    if (player.skills.getLevel('agility') < minimum) {
        player.sendMessage(`You need an agility level of at least ${minimum} to get past this trap!`);
        return false;
    }
    return keepsFooting(player, low, high);
};

/** A pair of trap tiles (spikes, pads): which way the other one lies from where the player stands. */
const towardsPair = (player: Player, objectId: number): [number, number] => {
    for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
    ] as const) {
        if (objectAt(player, objectId, new Position(player.position.x + dx, player.position.y + dy, ARENA_LEVEL))) {
            return [dx, dy];
        }
    }
    return [0, -1];
};

const floorSpikes = (player: Player, spikes: LandscapeObject) =>
    onObstacle(player, async () => {
        await pDelay(0);
        const [dx, dy] = towardsPair(player, FLOOR_SPIKES);
        if (!dodges(player, 20, 180, 250)) {
            player.sendMessage('You were hit by some floor spikes!');
            player.playSound(TrapSound.FLOOR_SPIKES);
            player.instance.animateGameObject(spikes, Seq.SPIKES);
            const back = new Position(player.position.x - dx, player.position.y - dy, ARENA_LEVEL);
            await glide(player, Seq.SPIKED_BACK, 11, back, 30, 60, directionOf(dx, dy), 1);
            hurt(player, trapDamage(player));
            return;
        }
        const over = new Position(player.position.x + 2 * dx, player.position.y + 2 * dy, ARENA_LEVEL);
        await glide(player, Seq.DIVE, 20, over, 30, 49, directionOf(dx, dy), 0);
        player.instance.animateGameObject(spikes, Seq.SPIKES);
        player.playSound(TrapSound.FLOOR_SPIKES_AVOID);
        await pDelay(0);
        player.skills.addExp('agility', XP.spikes);
    });

const pressurePad = (player: Player, pad: Position) =>
    onObstacle(player, async () => {
        await pDelay(0);
        const [dx, dy] = towardsPair(player, PRESSURE_PAD);
        if (!dodges(player, 20, 165, 235)) {
            player.sendMessage('You were hit by some falling rocks!');
            player.playSound(TrapSound.ROOF_COLLAPSE);
            player.instance.playGraphic(pad, ROOF_COLLAPSE);
            const back = new Position(player.position.x - dx, player.position.y - dy, ARENA_LEVEL);
            await glide(player, Seq.ROOF_HIT, 0, back, 34, 60, directionOf(dx, dy), 0);
            player.playSound(TrapSound.ROOF_COLLAPSE2);
            player.instance.playGraphic(pad, ROOF_COLLAPSE);
            await pDelay(0);
            hurt(player, trapDamage(player));
            return;
        }
        // As OSRS records it: the dive, the rocks and collapse_avoid on one tick, both 20 cycles on, and the rocks again
        // two ticks later (Lost City 377 plays the sound at once and the rocks only once)
        const over = new Position(player.position.x + 2 * dx, player.position.y + 2 * dy, ARENA_LEVEL);
        player.instance.playGraphic(pad, ROOF_COLLAPSE, 0, 20);
        player.playSound(TrapSound.COLLAPSE_AVOID, 1, 20);
        await glide(player, Seq.DIVE, 20, over, 30, 49, directionOf(dx, dy), 1);
        player.instance.playGraphic(pad, ROOF_COLLAPSE, 0, 0);
        player.skills.addExp('agility', XP.pressurePad);
    });

/** The saw blades' lanes (377's zones), each with its blade's tile and the landings on either side, by angle. */
interface BladeLane {
    area: { x: number; y: number; w: number; h: number; level: number };
    blade: Position;
    far: { hit: Position; hitDir: number; dive: Position; diveDir: number };
    near: { hit: Position; hitDir: number; dive: Position; diveDir: number };
}
const lane = (x: number, y: number, w: number, h: number, blade: Position, angle: number): BladeLane => {
    const at = (dx: number, dy: number) => new Position(blade.x + dx, blade.y + dy, ARENA_LEVEL);
    // 377's get_sawblades_coord: an east-facing blade, a north-facing one, and the third
    if (angle === 2) {
        return {
            area: { x, y, w, h, level: ARENA_LEVEL },
            blade,
            far: { hit: at(1, 3), hitDir: Glide.SOUTH, dive: at(1, -1), diveDir: Glide.SOUTH },
            near: { hit: at(1, -1), hitDir: Glide.NORTH, dive: at(1, 3), diveDir: Glide.NORTH },
        };
    }
    if (angle === 1) {
        return {
            area: { x, y, w, h, level: ARENA_LEVEL },
            blade,
            far: { hit: at(3, 1), hitDir: Glide.WEST, dive: at(-1, 1), diveDir: Glide.WEST },
            near: { hit: at(-1, 1), hitDir: Glide.EAST, dive: at(3, 1), diveDir: Glide.EAST },
        };
    }
    return {
        area: { x, y, w, h, level: ARENA_LEVEL },
        blade,
        far: { hit: at(3, -1), hitDir: Glide.WEST, dive: at(-1, -1), diveDir: Glide.WEST },
        near: { hit: at(-1, -1), hitDir: Glide.EAST, dive: at(3, -1), diveDir: Glide.EAST },
    };
};
const BLADE_LANES: BladeLane[] = [
    lane(2777, 9579, 3, 1, tile(2777, 9580), 3),
    lane(2783, 9573, 1, 3, tile(2782, 9573), 2),
    lane(2777, 9557, 3, 1, tile(2777, 9556), 1),
];

const sawBlades = (player: Player, way: BladeLane) =>
    onObstacle(player, async () => {
        const blade = objectAt(player, SAW_BLADES, way.blade);
        if (!blade) {
            return;
        }
        await pDelay(0);
        const side =
            Math.max(Math.abs(player.position.x - way.blade.x), Math.abs(player.position.y - way.blade.y)) > 1 ? way.far : way.near;
        if (!dodges(player, 40, 141, 191)) {
            await glide(player, Seq.SPIKED_BACK, 11, side.hit, 30, 60, side.hitDir, 0);
            player.sendMessage('You were hit by the spinning blades!');
            player.instance.animateGameObject(blade, Seq.SAW_TWIST);
            player.playSound(TrapSound.BLADE_HIT);
            await pDelay(0);
            hurt(player, trapDamage(player));
            return;
        }
        // The swing with the dive, as OSRS records it (Lost City 377 leaves it out); the blades and the landing a tick on
        player.playSound(TrapSound.BLADE_SWING, 1, 20);
        await glide(player, Seq.DIVE, 20, side.dive, 30, 49, side.diveDir, 0);
        player.instance.animateGameObject(blade, Seq.SAW_TWIST);
        player.playSound(TrapSound.LAND_FLAT, 1, 30);
        await pDelay(1);
        player.skills.addExp('agility', XP.sawBlades);
    });

/**
 * The dart traps, as Lost City 377's get_poisondart_vals has them: where the player steps, the pillar that fires, where
 * the camera goes and then goes on to, the dart's mark (the tile past the player), the landing past the trap, and the
 * landing a hit throws them to. OSRS records every value at the 2778,9568 trap.
 */
const DARTS: {
    at: Position;
    pillar: Position;
    camera: Position;
    cameraOn: Position;
    target: Position;
    dest: Position;
    fail: Position;
    direction: number;
}[] = [
    [42, 38, 42, 32, 42, 28, 38, 42, 42, 40, 42, 36, 42, 39, Glide.SOUTH],
    [42, 37, 42, 43, 42, 47, 46, 33, 42, 35, 42, 39, 42, 36, Glide.NORTH],
    [37, 21, 31, 21, 27, 21, 41, 25, 39, 21, 35, 21, 38, 21, Glide.WEST],
    [36, 21, 42, 21, 46, 21, 32, 17, 34, 21, 38, 21, 35, 21, Glide.EAST],
    [26, 32, 20, 32, 16, 32, 30, 36, 28, 32, 24, 32, 27, 32, Glide.WEST],
    [25, 32, 31, 32, 35, 32, 21, 28, 23, 32, 27, 32, 24, 32, Glide.WEST],
].map(([x, y, px, py, cx, cy, ox, oy, tx, ty, dx, dy, fx, fy, direction]) => ({
    at: tile(2752 + x, 9536 + y),
    pillar: tile(2752 + px, 9536 + py),
    camera: tile(2752 + cx, 9536 + cy),
    cameraOn: tile(2752 + ox, 9536 + oy),
    target: tile(2752 + tx, 9536 + ty),
    dest: tile(2752 + dx, 9536 + dy),
    fail: tile(2752 + fx, 9536 + fy),
    direction,
}));

const fireDart = (player: Player, from: Position, to: Position, duration: number): void => {
    for (const viewer of activeWorld.findNearbyPlayers(from, 32, player.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(from, to.x - from.x, to.y - from.y, DART, 0, 10, duration, 0, 0, 2, 40);
    }
};

const darts = (player: Player, trap: (typeof DARTS)[number]) =>
    onObstacle(player, async () => {
        await pDelay(0);
        if (!dodges(player, 40, 130, 180)) {
            player.playSound(TrapSound.DART_HIT);
            fireDart(player, trap.pillar, player.position, 25);
            await glide(player, Seq.SPIKED_BACK, 25, trap.fail, 44, 74, trap.direction, 0);
            player.sendMessage('You were hit by some darts, something on them makes you feel dizzy!');
            const agility = player.skills.getLevel('agility');
            player.skills.setLevel('agility', Math.max(0, agility - 2));
            hurt(player, trapDamage(player));
            return;
        }
        // The camera turns on the player and swings round to watch the dart go by (cam_lookat, cam_moveto twice)
        player.playSound(TrapSound.DART_AVOID);
        const { x, y } = player.position;
        player.camera.lookAt({ x, y, height: 100 }, { base: 100, scale: 100 });
        player.camera.moveTo({ x: trap.camera.x, y: trap.camera.y, height: 400 }, { base: 232, scale: 232 });
        await pDelay(0);
        player.playAnimation({ id: Seq.DART_DUCK, delay: 70 });
        fireDart(player, trap.pillar, trap.target, 150);
        player.camera.moveTo({ x: trap.cameraOn.x, y: trap.cameraOn.y, height: 440 }, { base: 5, scale: 4 });
        await pDelay(6);
        await walkOverTo(player, trap.dest);
        player.camera.reset();
        player.skills.addExp('agility', XP.darts);
    });

/** A step onto a trap's tile springs it. */
const stepped = ({ player, to, teleporting }: AreaEnterAction): void => {
    if (teleporting || player.lock.has('cutscene') || to.level !== ARENA_LEVEL) {
        return;
    }
    const spikes = objectAt(player, FLOOR_SPIKES, to);
    if (spikes) {
        player.walkingQueue.clear();
        void floorSpikes(player, spikes);
        return;
    }
    if (objectAt(player, PRESSURE_PAD, to)) {
        player.walkingQueue.clear();
        void pressurePad(player, to);
        return;
    }
    const dart = DARTS.find(trap => trap.at.equals(to));
    if (dart) {
        player.walkingQueue.clear();
        void darts(player, dart);
        return;
    }
    const blades = BLADE_LANES.find(
        way => to.x >= way.area.x && to.x < way.area.x + way.area.w && to.y >= way.area.y && to.y < way.area.y + way.area.h,
    );
    if (blades) {
        player.walkingQueue.clear();
        void sawBlades(player, blades);
    }
};

/** The arena's floor, where its traps lie: the step handler sorts out which, if any. */
const TRAP_AREAS = [
    ...[
        [2761, 9573],
        [2761, 9574],
        [2772, 9551],
        [2772, 9552],
        [2799, 9568],
        [2800, 9568],
        [2772, 9584],
        [2772, 9585],
        [2799, 9557],
        [2800, 9557],
        [2799, 9579],
        [2800, 9579],
    ].map(([x, y]) => ({ x, y, w: 1, h: 1, level: ARENA_LEVEL })),
    ...DARTS.map(({ at }) => ({ x: at.x, y: at.y, w: 1, h: 1, level: ARENA_LEVEL })),
    ...BLADE_LANES.map(({ area }) => area),
];

/** The timed blades' floors and the way each blade throws a player (377's ai_timer on the clerk). */
const TIMED_BLADES: { floor: Position; dx: number; dy: number; orientation: number }[] = [
    { floor: tile(2783, 9551), dx: 0, dy: 1, orientation: 2 },
    { floor: tile(2761, 9584), dx: 0, dy: 1, orientation: 2 },
    { floor: tile(2788, 9579), dx: 1, dy: 0, orientation: 3 },
];
/** The two slits a timed blade rises from: the one on its own tile, and the one it leans over to. */
const BLADE_SLITS = [3568, 3569];
/** 343 of 349 recorded (OSRS cap75, cap1102, cap1863); Lost City's 5 counts the tick it rises in. */
const BLADE_UP_TICKS = standsFor(5);

/** Raises the timed blades for a few ticks, their slits gone from the floor meanwhile, and throws anyone on them aside. */
export const raiseTimedBlades = (): void => {
    const instance = activeWorld.globalInstance;
    for (const { floor, dx, dy, orientation } of TIMED_BLADES) {
        const blade: LandscapeObject = { objectId: TIMED_BLADE, x: floor.x, y: floor.y, level: floor.level, type: 10, orientation };
        const slits = BLADE_SLITS.map((objectId, on) => ({ ...blade, objectId, x: floor.x + on * dx, y: floor.y + on * dy, type: 22 }));
        slits.forEach(slit => instance.hideGameObject(slit));
        instance.spawnGameObject(blade);
        void activeWorld.ticks(BLADE_UP_TICKS).then(() => {
            instance.despawnGameObject(blade);
            slits.forEach(slit => instance.showGameObject(slit));
        });
        for (const player of activeWorld.findNearbyPlayers(floor, 4, instance.instanceId)) {
            player.playSound(TrapSound.SAW_RISE);
            const onFloor = player.position.equals(floor);
            const beside = player.position.x === floor.x + dx && player.position.y === floor.y + dy;
            if (!onFloor && !beside) {
                continue;
            }
            const dest = onFloor
                ? new Position(floor.x - dx, floor.y - dy, floor.level)
                : new Position(player.position.x + dx, player.position.y + dy, floor.level);
            const direction =
                dest.y > player.position.y
                    ? Glide.SOUTH
                    : dest.x > player.position.x
                      ? Glide.WEST
                      : dest.x < player.position.x
                        ? Glide.EAST
                        : Glide.NORTH;
            player.sendMessage('You were hit by the saw blade!');
            // OSRS records sliced with the rise on the hit's tick (Lost City 377 leaves it out)
            player.playSound(TrapSound.SLICED);
            player.playAnimation({ id: Seq.STUMBLE_BACK, delay: 30 });
            player.exactMove(dest, 56, direction as 0 | 1 | 2 | 3, false, 30);
            hurt(player, trapDamage(player));
        }
    }
};

/** The two plank bridges: three rows of four, one row all sound, the outer planks of the others broken. */
const BRIDGES: { rows: number[]; xs: number[] }[] = [
    { rows: [9589, 9590, 9591], xs: [2798, 2799, 2800, 2801] },
    { rows: [9556, 9557, 9558], xs: [2765, 2766, 2767, 2768] },
];
const spawnedPlanks: LandscapeObject[] = [];
/**
 * The arena's clock rolls on a stream of its own: it runs for the whole world all the time, and on the world's stream
 * it would shift every roll of a seeded run.
 */
const clockRoll = streamOf('brimhaven-agility-arena');
export const clockBetween = (min: number, max: number): number => rollBetween(clockRoll, min, max);

const soundPlank = (): number => PLANKS[clockBetween(0, PLANKS.length - 1)];

/** Lays the bridges' planks afresh (377's ~agilityarena_change_planks). Called every 98 ticks by the clock. */
export const changePlanks = (): void => {
    const instance = activeWorld.globalInstance;
    for (const plank of spawnedPlanks.splice(0)) {
        instance.despawnGameObject(plank);
    }
    for (const { rows, xs } of BRIDGES) {
        const sound = clockBetween(0, rows.length - 1);
        rows.forEach((y, row) => {
            xs.forEach((x, index) => {
                const outer = index === 0 || index === xs.length - 1;
                const id = row === sound ? soundPlank() : outer ? BROKEN_PLANK : clockBetween(0, 1) === 0 ? soundPlank() : BROKEN_PLANK;
                const at = new Position(x, y, ARENA_LEVEL);
                // The map's own plank there, under the ones laid since
                const chunk = activeWorld.chunkManager.getChunkForWorldPosition(at);
                for (const old of [...PLANKS, BROKEN_PLANK]) {
                    const original = chunk.getFilestoreLandscapeObject(old, at);
                    if (original) {
                        instance.hideGameObject(original);
                    }
                }
                const plank: LandscapeObject = { objectId: id, x, y, level: ARENA_LEVEL, type: 22, orientation: index % 2 === 0 ? 1 : 3 };
                instance.spawnGameObject(plank);
                spawnedPlanks.push(plank);
            });
        });
    }
};

export default {
    pluginId: 'rs:agility_brimhaven_arena_traps',
    hooks: [{ type: 'area_enter', areas: TRAP_AREAS, handler: stepped }],
};
