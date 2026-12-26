import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import type { World } from '@engine/world/world';
import type { LandscapeObject } from '@runejs/filestore';

/** A packet the server sent the player, with the world tick it was sent on. */
interface Sent {
    tick: number;
}

export interface SentSound extends Sent {
    id: number;
    delay: number;
}

export interface SentLoc extends Sent {
    kind: 'set' | 'remove' | 'animate';
    id: number;
    x: number;
    y: number;
    type: number;
    rotation: number;
    anim?: number;
}

export interface SentCamera extends Sent {
    kind: 'move' | 'look';
    x: number;
    y: number;
    height: number;
    base: number;
    scale: number;
}

export interface SentShake extends Sent {
    axis: number;
    jitter: number;
    amplitude: number;
    frequency: number;
}

export interface SentGraphic extends Sent {
    id: number;
    x: number;
    y: number;
    height: number;
}

export interface SentProjectile extends Sent {
    id: number;
    from: { x: number; y: number };
    to: { x: number; y: number };
    startHeight: number;
    endHeight: number;
    flight: number;
    slope: number;
    offset: number;
}

/**
 * What the server sends one player, as a scene asserts it: sounds, objects put down, taken away and animated, the
 * cutscene camera and its shakes, spot animations and projectiles on tiles, jingles, songs, the minimap's state, the
 * side tabs and the chatbox's text, heads and head animations, each with its tick. It wraps the player's outgoing
 * packets, so it hears what reaches the client.
 */
export class SentToPlayer {
    public readonly sounds: SentSound[] = [];
    public readonly locs: SentLoc[] = [];
    public readonly cameras: SentCamera[] = [];
    public readonly shakes: SentShake[] = [];
    public readonly cameraResets: number[] = [];
    public readonly graphics: SentGraphic[] = [];
    public readonly projectiles: SentProjectile[] = [];
    public readonly jingles: Array<Sent & { id: number }> = [];
    public readonly songs: Array<Sent & { id: number }> = [];
    public readonly minimap: Array<Sent & { state: number }> = [];
    public readonly tabs: Array<Sent & { tab: number; widget: number | null }> = [];
    /** Text written into interfaces (a chatbox line, a speaker's name), by widget and child. */
    public readonly strings: Array<Sent & { widget: number; child: number; text: string }> = [];
    /** The NPC heads and head animations the chatbox showed. */
    public readonly heads: Array<Sent & { widget: number; npc: number }> = [];
    public readonly headAnimations: Array<Sent & { widget: number; anim: number }> = [];

    public constructor(
        player: Player,
        private readonly world: World,
    ) {
        const packets = player.outgoingPackets;
        const wrap = <K extends keyof typeof packets>(name: K, hear: (...args: any[]) => void): void => {
            const original = (packets[name] as (...args: any[]) => void).bind(packets);
            (packets as any)[name] = (...args: any[]) => {
                hear(...args);
                original(...args);
            };
        };
        const loc = (kind: SentLoc['kind'], object: LandscapeObject, at: Position, anim?: number): void => {
            this.locs.push({
                tick: this.tick,
                kind,
                id: object.objectId,
                x: at.x,
                y: at.y,
                type: object.type,
                rotation: object.orientation & 3,
                ...(anim === undefined ? {} : { anim }),
            });
        };
        wrap('playSound', (id: number, _plays?: number, delay?: number) => this.sounds.push({ tick: this.tick, id, delay: delay ?? 0 }));
        wrap('setLocationObject', (object: LandscapeObject, at: Position) => loc('set', object, at));
        wrap('removeLocationObject', (object: LandscapeObject, at: Position) => loc('remove', object, at));
        wrap('animateLocationObject', (object: LandscapeObject, at: Position, anim: number) => loc('animate', object, at, anim));
        const camera = (kind: SentCamera['kind']) => (at: Position, height: number, base: number, scale: number) =>
            this.cameras.push({ tick: this.tick, kind, x: at.x, y: at.y, height, base, scale });
        wrap('snapCameraTo', camera('move'));
        wrap('turnCameraTowards', camera('look'));
        wrap('resetCamera', () => this.cameraResets.push(this.tick));
        wrap('shakeCamera', (axis: number, jitter: number, amplitude: number, frequency: number) =>
            this.shakes.push({ tick: this.tick, axis, jitter, amplitude, frequency }),
        );
        wrap('sendStationaryGraphic', (at: Position, id: number, height?: number) =>
            this.graphics.push({ tick: this.tick, id, x: at.x, y: at.y, height: height ?? 0 }),
        );
        wrap(
            'sendProjectile',
            (
                at: Position,
                dx: number,
                dy: number,
                id: number,
                startHeight: number,
                endHeight: number,
                flight: number,
                _lockon: number,
                _delay: number,
                slope?: number,
                offset?: number,
            ) =>
                this.projectiles.push({
                    tick: this.tick,
                    id,
                    from: { x: at.x, y: at.y },
                    to: { x: at.x + dx, y: at.y + dy },
                    startHeight,
                    endHeight,
                    flight,
                    slope: slope ?? 16,
                    offset: offset ?? 64,
                }),
        );
        wrap('playQuickSong', (id: number) => this.jingles.push({ tick: this.tick, id }));
        wrap('playSong', (id: number) => this.songs.push({ tick: this.tick, id }));
        wrap('setMinimapState', (state: number) => this.minimap.push({ tick: this.tick, state }));
        wrap('sendTabWidget', (tab: number, widget: number | null) => this.tabs.push({ tick: this.tick, tab, widget }));
        wrap('updateWidgetString', (widget: number, child: number, text: string) =>
            this.strings.push({ tick: this.tick, widget, child, text }),
        );
        wrap('setWidgetNpcHead', (widget: number, _child: number, npc: number) => this.heads.push({ tick: this.tick, widget, npc }));
        wrap('playWidgetAnimation', (widget: number, _child: number, anim: number) =>
            this.headAnimations.push({ tick: this.tick, widget, anim }),
        );
    }

    private get tick(): number {
        return this.world.currentTick;
    }

    /** The ids of the sounds sent on a tick, in order. */
    public soundsOn(tick: number): number[] {
        return this.sounds.filter(sound => sound.tick === tick).map(sound => sound.id);
    }

    /** The first tick a line of text was written into an interface on, or null. */
    public textTick(text: string): number | null {
        return this.strings.find(string => string.text === text)?.tick ?? null;
    }

    /** The first tick a sound was sent on, or null. */
    public soundTick(id: number): number | null {
        return this.sounds.find(sound => sound.id === id)?.tick ?? null;
    }
}
