import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { setDarkness } from '@engine/interface/fade';
import { activeWorld } from '@engine/world';
import { Position } from '@engine/world/position';
import { GRAPPLING_SOUND, type GrappleLevels, mayGrapple, untieGrapple } from './grapple-gear';
import { onObstacle, pDelay, tick } from './obstacles';

/**
 * The crossbow grapple walls of 2006, as OSRS records them (research/MOVEMENT.md "Crossbow grapple shortcuts,
 * recorded (r230, 2025)", needs-source NS-49, NS-54, NS-69): a crossbow worn and a mithril grapple in the ammo slot,
 * each shortcut's own Agility, Ranged and Strength (Jagex's Knowledge Base, Oct 2006), no XP for any. The grapple is
 * fired three ticks after the player reaches the spot, with crossbow_grappling.
 */

const Sound = { WALL_JUMP: 2462 } as const;
const Seq = { FIRE_AND_CLIMB: 4455, WALL_JUMP_DOWN: 2586, WALL_LAND: 2588 } as const;
const GRAPPLE_SPOT = { id: 760, height: 92, delay: 0 } as const;

/** The darkness of the climb's fade, a tick at a time from its start (the 435 cache's black overlays). */
const CLIMB_DARKNESS = [1, 3, 4, 1, 0] as const;
/** The tick of the fade the player is put on the wall top. */
const CLIMB_TELEPORT = 2;

/** A wall climbed by grapple: the tile it is fired from, and where the player is put on top. */
interface WallClimb {
    object: number;
    at: [number, number];
    stand: [number, number];
    top: [number, number];
}

/**
 * The walls: Falador's (11 Agility, 19 Ranged, 37 Strength; recorded up both ways), Yanille's (39, 21, 38; recorded
 * three times, landing on the far wall-top tile).
 */
const WALLS: { needs: GrappleLevels; climbs: WallClimb[] }[] = [
    {
        needs: { agility: 11, ranged: 19, strength: 37 },
        climbs: [
            { object: 17050, at: [3032, 3389], stand: [3032, 3388], top: [3032, 3389] },
            { object: 17049, at: [3033, 3390], stand: [3033, 3390], top: [3033, 3389] },
        ],
    },
    {
        needs: { agility: 39, ranged: 21, strength: 38 },
        climbs: [
            { object: 17047, at: [2556, 3075], stand: [2556, 3075], top: [2556, 3073] },
            { object: 17047, at: [2556, 3072], stand: [2556, 3072], top: [2556, 3074] },
        ],
    },
];

/**
 * Up a wall, as recorded (Falador #349, Yanille #358): three ticks after reaching the spot, the fire-and-climb
 * (4455; 30 cycles on when clicked from the spot itself) with the grapple's spot anim and crossbow_grappling; eight
 * ticks later the view fades out, the player is put on the wall top two ticks on, and the view is clear two after.
 */
const climbWall =
    (needs: GrappleLevels, climb: WallClimb) =>
    async ({ player }: ObjectInteractionAction) => {
        if (!(await mayGrapple(player, needs))) {
            return;
        }
        const stand = new Position(climb.stand[0], climb.stand[1], 0);
        const fromTheSpot = player.position.equals(stand);
        return onObstacle(player, async () => {
            await pDelay(1);
            player.playAnimation({ id: Seq.FIRE_AND_CLIMB, delay: fromTheSpot ? 30 : 0 });
            player.playGraphics({ ...GRAPPLE_SPOT });
            player.playSound(GRAPPLING_SOUND);
            await activeWorld.ticks(8);
            for (const [step, darkness] of CLIMB_DARKNESS.entries()) {
                setDarkness(player, darkness);
                if (step === CLIMB_TELEPORT) {
                    player.playAnimation(-1);
                    player.teleport(new Position(climb.top[0], climb.top[1], 1));
                    untieGrapple(player);
                }
                if (step < CLIMB_DARKNESS.length - 1) {
                    await activeWorld.ticks(1);
                }
            }
        });
    };

/**
 * Down off a wall top (Jump): Falador's recorded jump (17052, #349): the jump (2586) and its sound a tick after, and
 * the next tick the player on the ground beyond the wall, landing (2588).
 */
// UNVERIFIED (CW-4): Falador's other wall top (17051) and Yanille's (17048) are not recorded and take 17052's jump. A
// recording of either would settle it.
const jumpDown = async ({ player, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        const dx = Math.sign(position.x - player.position.x);
        const dy = Math.sign(position.y - player.position.y);
        await tick();
        player.playAnimation(Seq.WALL_JUMP_DOWN);
        player.playSound(Sound.WALL_JUMP);
        await tick();
        player.teleport(new Position(position.x + dx, position.y + dy, 0));
        player.playAnimation(Seq.WALL_LAND);
    });

export default {
    pluginId: 'rs:agility_grapples',
    hooks: [
        ...WALLS.flatMap(({ needs, climbs }) =>
            climbs.map(climb => ({
                type: 'object_interaction',
                objectIds: `rs:object/${climb.object}`,
                options: 'grapple',
                walkTo: true,
                at: { x: climb.at[0], y: climb.at[1], level: 0 },
                handler: climbWall(needs, climb),
            })),
        ),
        {
            type: 'object_interaction',
            objectIds: ['rs:object/17052', 'rs:object/17051', 'rs:object/17048'],
            options: 'jump',
            walkTo: true,
            handler: jumpDown,
        },
    ],
};
