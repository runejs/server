import type { SkillWork } from '@engine/action/pipe/skill-turn.action';
import { gameId } from '@engine/config/item-keys';
import { tabIndex } from '@engine/interface/interface-state';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Hold } from '@engine/world/actor/player/lock';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import type { Direction } from '@engine/world/direction';
import { WorldInstance } from '@engine/world/instances';
import type { Item } from '@engine/world/items/item';
import type { Area } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { STANDARD_LOOK, type TeleportLook, leaveByTeleport } from '@plugins/buttons/magic-teleports.plugin';
import { depart } from '@plugins/combat/core/departure';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { v4 } from 'uuid';
import { type RandomEvent, eventOver, eventStays, isFree, mayBeVisited } from './events';
import { oneOf } from './rewards';
import { SMOKE_SOUND, puffOfSmoke } from './smoke';
import { appears, tileBeside, vanish, visitorTicks, whileThere } from './visitors';

/**
 * The rooms some random events take a player to. They stay until they have done what is wanted of them, over a logout too, and come
 * back to the tile they were taken from (Jagex's article, 2 November 2006): that tile is in their save for as long as they are away.
 * In most rooms the tabs above the pack are shut meanwhile, as on films, as recorded in OSRS and as Lost City 377 shuts them
 * (`~macro_events_hide_tabs`), so nothing can be dropped there, nor a teleport cast.
 *
 * UNVERIFIED (MR-50): how a player is taken: that whoever takes them comes in a puff of smoke, says so, and casts, as the genie does
 * to one he throws away. OSRS asks first, since 2014. A film of any of them would settle it.
 *
 * UNVERIFIED (MR-51): that everybody has a room to themselves but where films of 2006 show several players in one (see `shared`), where
 * all of OSRS's are shared; that one who logs out begins again when they are back, but on Evil Bob's island (see `welcomesBack`); and that one who dies there, of poison say, loses
 * nothing and is back where they were taken from. A film of a login in a room would settle the second.
 */
export interface Room {
    /** The event's name, and what a save knows the room by. */
    key: string;
    /** Where the player lands, in one of several places as it may be, and the tiles they may stand on. */
    lands: Position | Position[];
    /** Where they land and nowhere else when unset. */
    bounds?: Area;
    /** It stands in the world, for all to see, and is not the player's own. */
    inTheWorld?: boolean;
    /** All who are taken there are in it together, with one cast. A room is the player's own otherwise. */
    shared?: boolean;
    /** Who is there, the host first: his ticks are the room's. */
    cast?: CastMember[] | ((player: Player) => CastMember[]);
    /** The tabs that shut there, those of {@link SHUT} unless it says otherwise. */
    shuts?: number[];
    /** What a player looks like there, an NPC. */
    looks?: string;
    /** Things that lie about there and stay behind. Whatever else the player leaves on the ground goes with them. */
    props?: string[];
    /** Those they may not even carry out. */
    takenBack?: string[];
    /** A logout changes nothing there: they go on where they were, with all they had, and are welcomed with this. */
    welcomesBack?: string;
    /** What lies there for the taking, and is there again so many ticks later. */
    lies?: { item: string; at: Position[]; respawns: number };
    /** All that happens there. The player goes back when it is done, and has what it gives once they are. */
    plays: (stay: Stay) => Promise<Gift>;
    /** Ticks from the landing to all that. In OSRS one, as here when unset; none for the old man's word, two for the bee keeper's. */
    beginsAfter?: number;
    /** They land without the puff of smoke that is heard in the others. */
    landsInSilence?: boolean;
    /** What it gives is theirs as they are back, and not a tick later as from the others (OSRS: the drill, the mime and the maze). */
    givesAtOnce?: boolean;
    /** They come back without the puff of smoke that is heard from the others: by a teleport, to a jingle, or without a sound. */
    backInSilence?: boolean;
}

/** Somebody there, wandering so many tiles. */
export interface CastMember {
    npc: string;
    at: Position;
    face: Direction;
    roams?: number;
}

/** A room to which somebody takes the player, saying this. */
export interface RoomWithTaker extends Room {
    taker: {
        npc: string | ((player: Player) => string);
        says: (player: Player) => string;
        /** What he sounds like, besides the smoke. */
        sound?: string;
        /** What the player cries as they are swept off, in the way of a teleport spell and by nobody's hand. */
        cry?: string;
        /** How that looks and sounds, if not like the standard spells. */
        sweeps?: TeleportLook;
    };
    /** Which turns at a skill may bring it, for one that belongs to a skill: any of the others comes to anyone. */
    comesOf?: RandomEvent['comesOf'];
}

/** What a player gets for it, given as they stand where they were taken from again; and what is said then, for one who is still there. */
export type Gift = (player: Player) => void | (() => void);

/** Things for the pack, or at their feet when there is no room. */
export const things =
    (...items: Item[]): Gift =>
    player =>
        items.forEach(item => giveOrDrop(player, item));

/** Has something be the player's, once: when the script says so, or as they log out before it does. */
export const owes = (player: Player, gift: Gift): (() => void | (() => void)) => {
    let isOwed = true;
    const gives = (): void | (() => void) => {
        if (isOwed) {
            isOwed = false;
            notAtLogout();
            return gift(player);
        }
    };
    const notAtLogout = player.onLogout(() => void gives());
    return gives;
};

/** A player's stay in a room. */
export interface Stay {
    readonly player: Player;
    readonly host: Npc;
    readonly cast: readonly Npc[];
    /** They logged out here, and are back. */
    readonly isBack: boolean;
    /** What the room remembers of the player, through a logout as well. */
    readonly remembers: Record<string, unknown>;
    /** What is owed to the player who was sent here, kept through a logout. */
    readonly owed: Item[];
    /** The work they were taken from, if any, kept as well. */
    readonly work: SkillWork | undefined;
    /** The room's ticks. They end with the stay, by a rejection. */
    ticks: (count: number) => Promise<void>;
    /** Waits for something the player does. It ends with the stay as well. */
    until: <T>(asked: Promise<T>) => Promise<T>;
    /** Somebody else comes, and goes with the room. */
    adds: (npc: string, at: Position, face: Direction, roams?: number) => Promise<Npc>;
    /** They go there when they are done, and not to where they were taken from. */
    goesTo: (place: Position) => void;
}

/** What the save keeps while a player is away. */
interface Away {
    room: string;
    /** The tile they go to when they are done: the one they were taken from, or the one they were on their way to. */
    from: [x: number, y: number, level: number];
    owed?: Item[];
    remembers?: Record<string, unknown>;
    /** What they had put down there when they logged out: at their feet once they are back. */
    putDown?: Item[];
    work?: SkillWork;
}
const SAVED = 'randomEventRoom';
const awayOf = (player: Player): Away | undefined => player.savedMetadata[SAVED];

const rooms = new Map<string, Room>();
const stays = new WeakMap<Player, OpenStay>();

/** The tabs above the pack. */
export const UPPER_TABS = [
    tabIndex.combat,
    tabIndex.skills,
    tabIndex.quests,
    tabIndex.inventory,
    tabIndex.equipment,
    tabIndex.prayers,
    tabIndex.spells,
];
/**
 * The tabs that shut where a room does not say otherwise: friends, ignores, logout and music stay. So in the mime's room, in Frogland and in
 * the maze (films of 25 July and 14 June 2006 and 30 June 2007: sfgh3eU579A, qWXGTYFe12s, A0V4NJn11ow), and by Lost City's list.
 *
 * UNVERIFIED (CW-131): that the quiz, the bees and the pinball table shut the same: no film shows their tabs. One of each would settle it.
 */
const SHUT = [...UPPER_TABS, tabIndex.settings, tabIndex.emotes];

/** How long what they left on the ground there lies at their feet. */
const COMES_ALONG_TICKS = 300;

const OVER = 'The stay is over';

/** A room as it stands, with its people, for as long as a player is in it. */
class Place {
    public readonly cast: Npc[] = [];
    private guests = 0;
    private filled: Promise<void> | undefined;

    public constructor(public readonly instance: WorldInstance) {}

    public get isEmpty(): boolean {
        return this.guests === 0;
    }

    public enter(): void {
        this.guests++;
    }

    public leave(): void {
        this.guests--;
        if (this.isEmpty) {
            this.cast.filter(npc => npc.exists).forEach(npc => npc.despawn());
        }
    }

    /** Its people come for the first player there, and all who come later wait for the same. */
    public fill(room: Room, player: Player): Promise<void> {
        this.filled ??= this.fills(room, player);
        return this.filled;
    }

    public async adds(key: string, at: Position, face: Direction, roams = 0): Promise<Npc> {
        const npc = await activeWorld.spawnNpc(key, at.copy(), face, roams, this.instance, { respawn: false });
        this.cast.push(npc);
        if (this.isEmpty) {
            npc.despawn();
        }
        return npc;
    }

    private async fills(room: Room, player: Player): Promise<void> {
        const { cast = [] } = room;
        for (const { npc, at, face, roams } of typeof cast === 'function' ? cast(player) : cast) {
            await this.adds(npc, at, face, roams);
        }
        for (const at of room.lies?.at ?? []) {
            this.instance.spawnWorldItem(gameId(room.lies!.item), at.copy(), { respawns: room.lies!.respawns });
        }
    }
}

/** The shared rooms, as they stand. */
const halls = new Map<string, Place>();

const placeFor = (room: Room, player: Player): Place => {
    if (room.inTheWorld) {
        return new Place(activeWorld.globalInstance);
    }
    if (!room.shared) {
        return new Place(new WorldInstance(`room:${player.username}:${v4()}`));
    }
    const standing = halls.get(room.key);
    if (standing && !standing.isEmpty) {
        return standing;
    }
    const opened = new Place(new WorldInstance(`room:${room.key}:${v4()}`));
    halls.set(room.key, opened);
    return opened;
};

class OpenStay implements Stay {
    private readonly place: Place;
    private readonly hold: Hold;
    private readonly tabs = new Map<number, number | null>();
    private readonly notAtLogout: () => void;
    private end: (reason: unknown) => void = () => undefined;
    private readonly ended: Promise<never>;
    private open = true;

    public constructor(
        public readonly player: Player,
        private readonly room: Room,
        public readonly isBack: boolean,
    ) {
        this.ended = new Promise<never>((_, reject) => {
            this.end = reject;
        });
        this.ended.catch(() => undefined);
        this.place = placeFor(room, player);
        this.place.enter();
        player.instance = this.place.instance;
        if (room.looks) {
            player.transformInto(room.looks);
        }
        const { x, y, level } = Array.isArray(room.lands) ? oneOf(room.lands) : room.lands;
        player.teleport(new Position(x, y, level));
        player.refreshChunks();
        this.hold = player.lock.hold('room', { bounds: room.bounds ?? { x, y, w: 1, h: 1, level } });
        if (!isBack) {
            // In the tick of the landing: 25 landings in 21 of OSRS's recordings, in eleven of these rooms
            this.shutTabs();
        }
        // Their save keeps them here, and what they have put down
        this.notAtLogout = player.onLogout(() => {
            const away = awayOf(player);
            if (away) {
                away.putDown = [...(away.putDown ?? []), ...this.takesUp()];
            }
            this.close();
        });
        stays.set(player, this);
    }

    public get cast(): readonly Npc[] {
        return this.place.cast;
    }

    public get host(): Npc {
        return this.cast[0];
    }

    public get remembers(): Record<string, unknown> {
        const away = awayOf(this.player);
        if (!away) {
            return {};
        }
        away.remembers ??= {};
        return away.remembers;
    }

    public get owed(): Item[] {
        return awayOf(this.player)?.owed ?? [];
    }

    public get work(): SkillWork | undefined {
        return awayOf(this.player)?.work;
    }

    public ticks(count: number): Promise<void> {
        // The player's own queue would shut what they have open
        return this.until(this.cast.length > 0 ? visitorTicks(this.host, count) : activeWorld.ticks(count));
    }

    public until<T>(asked: Promise<T>): Promise<T> {
        return Promise.race([asked, this.ended]);
    }

    /** After the room's own: the first of them is the host, whose ticks are the stay's, whenever the room begins. */
    public async adds(npc: string, at: Position, face: Direction, roams?: number): Promise<Npc> {
        await this.place.fill(this.room, this.player);
        return this.place.adds(npc, at, face, roams);
    }

    private isSentElsewhere = false;

    public goesTo({ x, y, level }: Position): void {
        const away = awayOf(this.player);
        if (away) {
            away.from = [x, y, level];
            this.isSentElsewhere = true;
        }
    }

    /** The event from the landing to the way home. One that breaks down lets its player out, with what they were owed. */
    public async run(): Promise<void> {
        try {
            await this.plays();
        } catch (reason) {
            // In plain words it is somebody gone, not a fault
            if (this.open && typeof reason !== 'string') {
                const { player, owed } = this;
                this.goBack();
                owed.forEach(item => giveOrDrop(player, item));
            }
            throw reason;
        }
    }

    private async plays(): Promise<void> {
        const { player, room } = this;
        const { beginsAfter = 1 } = room;
        const isFilled = this.place.fill(room, player);
        if (this.isBack || beginsAfter > 0) {
            await isFilled;
        } else {
            // Begun before its people stand there: that they fail to come ends the stay all the same
            isFilled.catch(this.end);
        }
        if (!this.open) {
            return;
        }
        if (room.welcomesBack) {
            player.savedMetadata.welcome = room.welcomesBack;
        }
        if (!this.isBack || !room.welcomesBack) {
            // What one who logged out there still had of it: all begins again
            this.takesBack();
        }
        if (this.isBack) {
            await this.ticks(1);
            // After the login's own
            this.shutTabs();
        } else if (beginsAfter > 0) {
            await this.until(activeWorld.ticks(beginsAfter));
        }
        while (!isFree(player)) {
            await this.ticks(1);
        }
        const gives = owes(player, await room.plays(this));
        this.goBack();
        if (!room.givesAtOnce) {
            await activeWorld.ticks(1);
        }
        if (!room.backInSilence && !room.givesAtOnce && !player.hasLeft) {
            player.playSound(SMOKE_SOUND.comes);
        }
        gives()?.();
    }

    /** Back to the tile they were taken from, with everything as it was. */
    private goBack(): void {
        const { player } = this;
        const from = awayOf(player)?.from ?? [player.position.x, player.position.y, player.position.level];
        this.letGo();
        player.teleport(new Position(...from));
        player.refreshChunks();
        player.stopAnimation();
        if (this.isSentElsewhere || (this.room.givesAtOnce && !this.room.backInSilence)) {
            player.playSound(SMOKE_SOUND.comes);
        }
    }

    /** The player is in the world again, and the event over; where they stand is for whoever moves them. */
    public letGo(): void {
        const { player } = this;
        const away = awayOf(player);
        const from = away?.from;
        const comesAlong = [...(away?.putDown ?? []), ...this.takesUp()];
        this.takesBack();
        this.close();
        delete player.savedMetadata[SAVED];
        delete player.savedMetadata.welcome;
        if (this.room.looks) {
            player.transformInto(null);
        }
        player.interfaceState.closeAllSlots();
        this.tabs.forEach((widget, tab) => player.setSidebarWidget(tab, widget));
        // Which leaves the room empty, and its people with it
        player.instance = activeWorld.globalInstance;
        if (from) {
            comesAlong.forEach(item =>
                player.instance.spawnWorldItem(item, new Position(...from), { owner: player, expires: COMES_ALONG_TICKS }),
            );
        }
        eventOver(player);
    }

    /** The player's things on the ground there, whoever else has been. They are taken up. */
    private takesUp(): Item[] {
        const { props = [], takenBack = [], inTheWorld } = this.room;
        if (inTheWorld) {
            return [];
        }
        const stays = [...props, ...takenBack].map(prop => gameId(prop));
        const { instance } = this.place;
        const left = [...instance.chunkModifications.values()]
            .flatMap(({ mods }) => [...mods.values()].flatMap(({ worldItems }) => worldItems))
            .filter(({ itemId, droppedBy }) => droppedBy === this.player && !stays.includes(itemId));
        left.forEach(item => instance.despawnWorldItem(item));
        return left.map(({ itemId, amount, data }) => ({ itemId, amount, ...(data ? { data } : {}) }));
    }

    private takesBack(): void {
        const { inventory } = this.player;
        for (const key of this.room.takenBack ?? []) {
            for (const slot of inventory.findAll(gameId(key))) {
                inventory.set(slot, null);
            }
        }
    }

    private close(): void {
        if (!this.open) {
            return;
        }
        this.open = false;
        stays.delete(this.player);
        this.notAtLogout();
        this.hold.release();
        this.end(OVER);
        this.place.leave();
    }

    private shutTabs(): void {
        for (const tab of this.room.shuts ?? SHUT) {
            this.tabs.set(tab, this.player.sidebarWidget(tab));
            this.player.setSidebarWidget(tab, null);
        }
    }
}

/** The stay a player is on, in the room of this name. */
export const stayIn = (player: Player, key: string): Stay | undefined => {
    const stay = stays.get(player);
    return stay && awayOf(player)?.room === key ? stay : undefined;
};

/** One thing the player does in a room, for the script there that waits for it. */
export const awaited = <T>() => {
    const waiting = new WeakMap<Stay, (did: T) => void>();
    return {
        next: (stay: Stay): Promise<T> => stay.until(new Promise<T>(resolve => waiting.set(stay, resolve))),
        does: (player: Player, room: string, did: T): void => {
            const stay = stayIn(player, room);
            if (stay) {
                waiting.get(stay)?.(did);
                waiting.delete(stay);
            }
        },
    };
};

const enter = (player: Player, room: Room, isBack = false): void => whileThere(new OpenStay(player, room, isBack).run());

/** Another place to bring somebody back to than the tile they were taken from, or nothing where that tile will do. */
export type WayBackRule = (player: Player, from: Position) => Position | undefined;
const wayBackRules = new Map<string, WayBackRule>();

/**
 * Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again): for a place that goes on without
 * whoever is taken out of it. What an event gives, and what they had put down there, comes to where they are brought back.
 */
export const setWayBackRule = (name: string, rule: WayBackRule): void => {
    wayBackRules.set(name, rule);
};

const wayBack = (player: Player, from: Position): Position => {
    for (const rule of wayBackRules.values()) {
        const elsewhere = rule(player, from);
        if (elsewhere) {
            return elsewhere;
        }
    }
    return from;
};

/** Puts the player in a room now; `backTo` is where they go when they are done with it, and the rest what the save keeps with it. */
export const sendTo = (player: Player, room: Room, backTo: Position, keeps: Pick<Away, 'owed' | 'work'> = {}): void => {
    const { x, y, level } = wayBack(player, backTo);
    const away: Away = { room: room.key, from: [x, y, level], ...keeps };
    player.savedMetadata[SAVED] = away;
    eventStays(player, room.key);
    enter(player, room);
};

/** human_castteleport */
const CASTS = 714;

/** He says his word, and has the player away as soon as nothing keeps them: a trade or a bank is let finish first. */
const takes = async (player: Player, room: RoomWithTaker, beside: Position, work: SkillWork | undefined): Promise<void> => {
    const { npc: whom } = room.taker;
    const visit = await appears(player, beside, typeof whom === 'function' ? whom(player) : whom, true);
    visit.over = true;
    visit.done = true;
    const { npc } = visit;
    npc.face(player, false, false);
    npc.say(room.taker.says(player));
    // Evil Bob's two in one tick: OSRS, rsprox 73 tick 1001 and 1718 tick 6501
    [SMOKE_SOUND.comes, room.taker.sound].forEach(sound => sound && player.playSound(sound));
    await visitorTicks(npc, 2);
    while (mayBeVisited(player) && !isFree(player)) {
        await visitorTicks(npc, 1);
    }
    if (!mayBeVisited(player)) {
        eventOver(player);
        vanish(visit);
        return;
    }
    const backTo = player.position.copy();
    const { cry, sweeps = STANDARD_LOOK } = room.taker;
    if (cry) {
        player.forceChat(cry);
        const isGone = await leaveByTeleport(player, sweeps).finally(() => vanish(visit, false));
        if (isGone && mayBeVisited(player)) {
            sendTo(player, room, backTo, { work });
        } else {
            eventOver(player);
        }
        return;
    }
    npc.playAnimation(CASTS);
    const arrived = depart(player);
    try {
        await player.delayManager.scriptDelay(1).finally(() => vanish(visit, false));
        if (!mayBeVisited(player)) {
            eventOver(player);
            return;
        }
        puffOfSmoke(player.instance, player.position);
        sendTo(player, room, player.position, { work });
        if (!room.landsInSilence) {
            player.playSound(SMOKE_SOUND.comes);
        }
    } finally {
        arrived();
    }
};

/** Has a save know a room. */
export const addRoom = (room: Room): Room => {
    rooms.set(room.key, room);
    return room;
};

/** A room's event: whoever takes a player there comes for them. */
export const roomEvent = (room: RoomWithTaker): RandomEvent => {
    addRoom(room);
    return {
        key: room.key,
        general: !room.comesOf,
        comesOf: room.comesOf,
        begin: (player, turn) => {
            const beside = tileBeside(player);
            if (!beside) {
                return false;
            }
            whileThere(takes(player, room, beside, turn?.work));
            return true;
        },
    };
};

/** One who logged out in a room is there still. If the room is no more, they are back where they were taken from. */
export const stayOn = (player: Player): void => {
    const away = awayOf(player);
    if (!away) {
        return;
    }
    const room = rooms.get(away.room);
    if (room) {
        eventStays(player, room.key);
        enter(player, room, true);
        return;
    }
    delete player.savedMetadata[SAVED];
    delete player.savedMetadata.welcome;
    // As it may have left them
    player.transformInto(null);
    player.teleport(new Position(...away.from));
};

/** A death in a room takes nothing, and leaves the player where they were taken from. Undefined for one who is in none. */
export const diesInRoom = (player: Player): Position | undefined => {
    const stay = stays.get(player);
    const away = awayOf(player);
    if (!stay || !away) {
        return undefined;
    }
    stay.letGo();
    return new Position(...away.from);
};
