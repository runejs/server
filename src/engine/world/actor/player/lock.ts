import { type Area, areaContains } from '@engine/world/map/area';
import type { Position } from '@engine/world/position';

/**
 * What a hold keeps the player from doing.
 *
 * - `cutscene`: everything the player would do on their own initiative. Walking, clicking the world, items, spells,
 *   buttons and logging out are refused; the chatbox dialogue the cutscene shows can still be clicked through. The
 *   cutscene moves the player itself, so this is not a delay: a delay would stop scripted movement as well.
 * - `encounter`: leaving. The player fights, eats and uses interfaces as usual, but cannot step out of the
 *   encounter's bounds, be teleported out of them, or log out, until whatever holds them lets go.
 * - `room`: leaving, but by logging out. The player is somewhere they stay until they have done what is wanted of them, over a
 *   logout too, which is for whoever holds them to see to.
 * - `death`: using or dropping what they carry, which falls or is kept as they stand. Their prayers they may still
 *   change. Walking and the world are refused by the death's own delay.
 */
export type HoldKind = 'cutscene' | 'encounter' | 'room' | 'death';

export interface HoldOptions {
    /** The tiles an encounter or a room keeps the player on. Without bounds an encounter only refuses logging out. */
    bounds?: Area;
    /** What the player is told when they try to leave or log out; an empty line says nothing. */
    message?: string;
    /** What they are told when they try to log out, when it is not that; an empty line lets them. */
    logoutMessage?: string;
    /**
     * Whether a blow already on its way to the player, a missile in the air, comes to nothing while the hold is up. A
     * spell's drain or freeze is applied as it is cast, not as it lands, so this does not stop it.
     */
    unhurt?: boolean;
    /**
     * Whether the script that holds the player plays out before a death takes them, or before they leave the world with their connection
     * lost: it goes on moving them, and would leave them hanging halfway, or drag them from where the dead come back. A cutscene's does
     * unless told otherwise. Lost City's engine has it so for every script (Player.canAccess, asked by a death's queue and by a logout).
     * One that stops by itself when its hold is broken says no.
     */
    playsOut?: boolean;
}

/** Why a hold was broken rather than released by whoever put it up. */
export type HoldBreak = 'logout' | 'death';

export interface Hold {
    readonly kind: HoldKind;
    readonly bounds: Area | null;
    readonly message: string;
    readonly logoutMessage: string;
    readonly unhurt: boolean;
    readonly held: boolean;
    /** Lets go. Releasing a hold twice is harmless. */
    release(): void;
    /** Calls the listener once if the hold is broken (the player logged out or died) before it is released. */
    onBroken(listener: (reason: HoldBreak) => void): void;
}

const DEFAULT_MESSAGES: Record<HoldKind, string> = {
    cutscene: "You can't do that right now.",
    encounter: 'A magical force keeps you here.',
    room: 'A magical force keeps you here.',
    death: '',
};

/**
 * What a cutscene lets through from the client. Anything not listed is dropped while a cutscene holds the player:
 * a whitelist, so a packet added later is locked out until someone decides otherwise.
 */
const CUTSCENE_ALLOWED: ReadonlySet<number> = new Set([
    // Keepalives, focus and mouse reports, camera turns: the junk the client sends on its own
    234, 160, 216, 13, 58, 121, 178,
    // The client release check
    200,
    // Private messages, friends and ignore lists, chat settings
    207, 114, 251, 255, 28, 32,
    // Examine an item, NPC or object: it only prints a line
    148, 151, 247,
    // A flashing tab's icon clicked
    44,
    // The client closing its interfaces (a close button): the dialogue it shows is over
    176,
]);

/**
 * Clicks on what the player carries or wears: an item's options, its drop, an item used on something, a spell cast on one. Lost City
 * 377's engine takes none of them from a player its script holds (OpHeldHandler, OpHeldUHandler, OpHeldTHandler, InvButtonHandler).
 */
export const ITEM_CLICKS: ReadonlySet<number> = new Set([38, 98, 228, 26, 147, 124, 240, 102, 163, 29, 40, 208, 24, 110, 172, 21]);

/** The logout tab's "Click here to logout" button. */
export const LOGOUT_BUTTON = 6;

const WIDGET_INTERACTION = 132;
const COMMAND = [246, 248];

/**
 * What the player's client asked for, as far as a hold needs to know.
 */
export interface InboundRequest {
    opcode: number;
    /** For a widget interaction (opcode 132): the widget clicked. */
    widgetId?: number;
    /** Whether the player may use admin commands. */
    admin: boolean;
    /** The widget open in the chatbox, if any. */
    chatboxWidgetId: number | null;
}

interface BreakableHold extends Hold {
    readonly playsOut: boolean;
    break(reason: HoldBreak): void;
}

/**
 * The holds on one player. Several can be up at once (a cutscene that opens a boss encounter); each is released by
 * whoever put it up, and the player is free once none is left.
 */
export class PlayerLock {
    private readonly holds = new Set<BreakableHold>();
    /** What waits for the last script to have played out. */
    private waiting: (() => void)[] = [];

    public hold(kind: HoldKind, options: HoldOptions = {}): Hold {
        const holds = this.holds;
        let held = true;
        const listeners: Array<(reason: HoldBreak) => void> = [];
        const hold: BreakableHold = {
            kind,
            bounds: options.bounds ?? null,
            message: options.message ?? DEFAULT_MESSAGES[kind],
            logoutMessage: options.logoutMessage ?? options.message ?? DEFAULT_MESSAGES[kind],
            unhurt: options.unhurt ?? false,
            playsOut: options.playsOut ?? kind === 'cutscene',
            get held() {
                return held;
            },
            release: () => {
                held = false;
                holds.delete(hold);
                if (!this.playingOut) {
                    for (const goesOn of this.waiting.splice(0)) {
                        goesOn();
                    }
                }
            },
            onBroken: listener => {
                listeners.push(listener);
            },
            break: reason => {
                if (!held) {
                    return;
                }
                hold.release();
                for (const listener of listeners.splice(0)) {
                    listener(reason);
                }
            },
        };
        holds.add(hold);
        return hold;
    }

    /**
     * Breaks every hold: the player has logged out or died, and whatever held them must stop and clean up.
     */
    public breakAll(reason: HoldBreak): void {
        for (const hold of [...this.holds]) {
            hold.break(reason);
        }
    }

    /** Whether a script has the player that is to play out first. */
    public get playingOut(): boolean {
        return [...this.holds].some(hold => hold.playsOut);
    }

    /** Resolves as the last such script lets go, or as the player leaves the world: ask {@link playingOut} first. */
    public whenPlayedOut(): Promise<void> {
        return new Promise(resolve => this.waiting.push(resolve));
    }

    public has(kind: HoldKind): boolean {
        for (const hold of this.holds) {
            if (hold.kind === kind) {
                return true;
            }
        }
        return false;
    }

    public get locked(): boolean {
        return this.holds.size !== 0;
    }

    /**
     * Whether a packet from the client is played or dropped. A cutscene drops nearly all input and a death what is done with
     * items; an encounter's limits are checked where the player would leave.
     */
    public accepts(request: InboundRequest): boolean {
        if (this.has('death') && ITEM_CLICKS.has(request.opcode)) {
            return false;
        }
        if (!this.has('cutscene')) {
            return true;
        }
        if (CUTSCENE_ALLOWED.has(request.opcode)) {
            return true;
        }
        if (request.opcode === WIDGET_INTERACTION) {
            // Continue and the options of the dialogue the cutscene shows, nothing else
            return request.widgetId !== undefined && request.widgetId === request.chatboxWidgetId;
        }
        if (COMMAND.includes(request.opcode)) {
            return request.admin;
        }
        return false;
    }

    /**
     * Why the player may not log out right now, or null when they may.
     */
    public logoutRefusal(): string | null {
        const cutscene = this.first('cutscene');
        if (cutscene) {
            // UNVERIFIED (CU-1): the words are ours. In Lost City only a script's own p_preventlogout refuses a logout, with
            // its own words (content-377 engine.rs2:252, login_logout/scripts/logout.rs2:14). A video of 2005-07 with a
            // logout tried in a cutscene would settle it
            return "You can't log out during a cutscene.";
        }
        const encounter = this.first('encounter');
        return encounter ? encounter.logoutMessage : null;
    }

    /**
     * Whether the player may stand on a tile: false when an encounter's or a room's bounds leave it out.
     */
    public mayStandOn(position: Position): boolean {
        for (const hold of this.holds) {
            if (hold.kind !== 'cutscene' && hold.bounds && !areaContains(hold.bounds, position)) {
                return false;
            }
        }
        return true;
    }

    /**
     * The message for a refused step or teleport out of an encounter or a room, an empty one for none.
     */
    public get leaveRefusal(): string {
        return (this.first('encounter') ?? this.first('room'))?.message ?? DEFAULT_MESSAGES.encounter;
    }

    /** Whether the player is somewhere they may not leave. */
    public get confined(): boolean {
        return this.has('encounter') || this.has('room');
    }

    /**
     * Whether attacks on the player are refused: nothing fights a player who is watching a cutscene.
     */
    public get untouchable(): boolean {
        return this.has('cutscene');
    }

    /**
     * Whether a blow that lands now comes to nothing: only while a hold that asked for it is up.
     */
    public get unhurt(): boolean {
        return [...this.holds].some(hold => hold.unhurt);
    }

    private first(kind: HoldKind): Hold | null {
        for (const hold of this.holds) {
            if (hold.kind === kind) {
                return hold;
            }
        }
        return null;
    }
}
