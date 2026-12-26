import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';

/**
 * A tile the cutscene camera stands over or looks at, and how far above the ground there it is, in the client's
 * world units (128 to a tile). The client takes the ground at the target tile on the player's own floor.
 */
export interface CameraTarget {
    x: number;
    y: number;
    height: number;
}

/**
 * How the client moves the camera to a new target, every 20 ms client cycle: `base` world units, plus `scale`
 * thousandths of the distance still to go. A scale of 100 or more puts it there at once; the client keeps both rates
 * either way and turns by them every cycle after (client Game.java:1158-1260), so they are sent as given.
 */
export interface CameraSpeed {
    base: number;
    scale: number;
}

/** At once, with no rates for the turns after: what a step without a speed sends. */
export const SNAP: CameraSpeed = { base: 0, scale: 100 };

/** What a camera shake moves, as the client numbers it. */
export const SHAKE_AXES = { x: 0, height: 1, y: 2, yaw: 3, pitch: 4 } as const;
export type ShakeAxis = keyof typeof SHAKE_AXES;

interface CameraCommand {
    kind: 'move' | 'look';
    target: CameraTarget;
    speed: CameraSpeed;
}

/**
 * The player's cutscene camera. The client reads a camera target as a tile of the map region it last loaded, and
 * loading a region ends its cutscene camera; so commands wait here and are sent after the tick's region packet,
 * which is what 2004scape does too, and the camera is put back after any region the server sends while it is in use.
 */
export class CameraDirector {
    private readonly pending: CameraCommand[] = [];
    // Where the client's camera was last sent: what a region rebuild has to put back
    private standing: CameraTarget | null = null;
    private looking: CameraTarget | null = null;

    public constructor(private readonly player: Player) {}

    /** Whether the camera is away from the player, or is about to be. */
    public get active(): boolean {
        return this.standing !== null || this.looking !== null || this.pending.length !== 0;
    }

    public moveTo(target: CameraTarget, speed: CameraSpeed = SNAP): void {
        this.pending.push({ kind: 'move', target: { ...target }, speed });
    }

    public lookAt(target: CameraTarget, speed: CameraSpeed = SNAP): void {
        this.pending.push({ kind: 'look', target: { ...target }, speed });
    }

    /**
     * Shakes the camera along one axis until the camera is reset: `jitter` is random noise either way, `amplitude`
     * and `frequency` a swing. Random, so two runs never draw the same frames.
     */
    public shake(axis: ShakeAxis, jitter: number, amplitude: number, frequency: number): void {
        this.player.outgoingPackets.shakeCamera(SHAKE_AXES[axis], jitter, amplitude, frequency);
    }

    /**
     * Gives the player their own camera back at once, and stops every shake.
     */
    public reset(): void {
        this.pending.length = 0;
        this.standing = null;
        this.looking = null;
        this.player.outgoingPackets.resetCamera();
    }

    /**
     * Sends what is waiting, after the region packet of the tick when there was one. A region sent while the camera
     * is away from the player ended the client's cutscene camera, so the camera is first put back where it was. But one that the new
     * region does not reach has been left behind, by a player taken far off in the middle of a scene, and the client's own view stays: such a
     * tile fits no byte, and went out as 0, a look at the corner of the map.
     */
    public flush(regionSent: boolean): void {
        const commands: CameraCommand[] = [];
        const reached = (target: CameraTarget): boolean => this.player.outgoingPackets.reaches(target);
        if (regionSent) {
            if ([this.standing, this.looking].some(target => target !== null && !reached(target))) {
                this.standing = null;
                this.looking = null;
            }
            if (this.standing) {
                commands.push({ kind: 'move', target: this.standing, speed: SNAP });
            }
            if (this.looking) {
                commands.push({ kind: 'look', target: this.looking, speed: SNAP });
            }
        }
        commands.push(...this.pending.splice(0).filter(({ target }) => reached(target)));

        const level = this.player.position.level;
        for (const { kind, target, speed } of commands) {
            const at = new Position(target.x, target.y, level);
            if (kind === 'move') {
                this.standing = target;
                this.player.outgoingPackets.snapCameraTo(at, target.height, speed.base, speed.scale);
            } else {
                this.looking = target;
                this.player.outgoingPackets.turnCameraTowards(at, target.height, speed.base, speed.scale);
            }
        }
    }
}
