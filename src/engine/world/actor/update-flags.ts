import type { Position } from '../position';
import type { Actor } from './actor';

/**
 * A specific chat message.
 */
export interface ChatMessage {
    color?: number;
    effects?: number;
    data?: Buffer;
    message?: string;
}

/**
 * A graphic.
 */
export interface Graphic {
    id: number;
    height: number;
    delay?: number;
}

/**
 * An animation.
 */
export interface Animation {
    id: number;
    delay?: number;
}

export enum DamageType {
    NO_DAMAGE = 0,
    DAMAGE = 1,
    POISON = 2,
}

/**
 * Which of an actor's two hit-splat slots a hit took this tick.
 */
export type DamageSlot = 'first' | 'second';

/**
 * An instance of damage.
 */
export interface Damage {
    damageDealt: number;
    damageType: DamageType;
    remainingHitpoints: number;
    maxHitpoints: number;
}

/**
 * Various actor updating flags.
 */
export class UpdateFlags {
    private _mapRegionUpdateRequired: boolean;
    private _appearanceUpdateRequired: boolean;
    private _chatMessages: ChatMessage[];
    private _facePosition: Position | null;
    private _faceActor: Actor | 'CLEAR' | null;
    private _graphics: Graphic | null;
    private _animation: Animation | null;
    private _damage: Damage | null;
    private _secondaryDamage: Damage | null;
    /** Words over a player's head that are not chat: a cutscene line, a shout. NPCs say theirs as chat messages. */
    private _overheadText: string | null;

    public constructor() {
        this._chatMessages = [];
        this.reset();
    }

    public reset(): void {
        this._mapRegionUpdateRequired = false;
        this._appearanceUpdateRequired = false;
        this._facePosition = null;
        this._faceActor = null;
        this._graphics = null;
        this._animation = null;
        this._damage = null;
        this._secondaryDamage = null;
        this._overheadText = null;

        if (this._chatMessages.length !== 0) {
            this._chatMessages.shift();
        }
    }

    /**
     * Records a hit to show this tick. The client draws two splats on a player and one on an NPC, so the
     * player sync sends both slots and the NPC sync only the first; a caller that gets `null` back, or
     * `'second'` for an NPC, has a splat to show on a later tick.
     *
     * @returns The slot the hit took, or `null` when both are taken this tick.
     */
    public addDamage(amount: number, type: DamageType, remainingHitpoints: number, maxHitpoints: number): DamageSlot | null {
        const damage: Damage = {
            damageDealt: amount,
            damageType: type,
            remainingHitpoints,
            maxHitpoints,
        };

        if (this._damage === null) {
            this._damage = damage;
            return 'first';
        }
        if (this._secondaryDamage === null) {
            this._secondaryDamage = damage;
            return 'second';
        }
        return null;
    }

    public addChatMessage(chatMessage: ChatMessage): void {
        if (this._chatMessages.length > 4) {
            return;
        }

        this._chatMessages.push(chatMessage);
    }

    /**
     * Determines if any update is required. When false will short circuit
     * the entire update process.
     */
    public get updateBlockRequired(): boolean {
        return (
            this._appearanceUpdateRequired ||
            this._chatMessages.length !== 0 ||
            this._facePosition !== null ||
            this._graphics !== null ||
            this._animation !== null ||
            this._faceActor !== null ||
            this._damage !== null ||
            this._secondaryDamage !== null ||
            this._overheadText !== null
        );
    }

    public get mapRegionUpdateRequired(): boolean {
        return this._mapRegionUpdateRequired;
    }

    public set mapRegionUpdateRequired(value: boolean) {
        this._mapRegionUpdateRequired = value;
    }

    public get appearanceUpdateRequired(): boolean {
        return this._appearanceUpdateRequired;
    }

    public set appearanceUpdateRequired(value: boolean) {
        this._appearanceUpdateRequired = value;
    }

    public get chatMessages(): ChatMessage[] {
        return this._chatMessages;
    }

    public set chatMessages(value: ChatMessage[]) {
        this._chatMessages = value;
    }

    public get facePosition(): Position | null {
        return this._facePosition;
    }

    public set facePosition(value: Position | null) {
        this._facePosition = value;
    }

    public get faceActor(): Actor | 'CLEAR' | null {
        return this._faceActor;
    }

    public set faceActor(value: Actor | 'CLEAR' | null) {
        this._faceActor = value;
    }

    public get graphics(): Graphic | null {
        return this._graphics;
    }

    public set graphics(value: Graphic | null) {
        this._graphics = value;
    }

    public get animation(): Animation | null {
        return this._animation;
    }

    public set animation(value: Animation | null) {
        this._animation = value;
    }

    public get overheadText(): string | null {
        return this._overheadText;
    }

    public set overheadText(value: string | null) {
        this._overheadText = value;
    }

    public get damage(): Damage | null {
        return this._damage;
    }

    public set damage(value: Damage | null) {
        this._damage = value;
    }

    /**
     * The second hit of the tick, which only the player sync can show.
     */
    public get secondaryDamage(): Damage | null {
        return this._secondaryDamage;
    }
}
