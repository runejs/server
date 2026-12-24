import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Hold } from '@engine/world/actor/player/lock';
import { type Player, SidebarTab } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import type { Direction } from '@engine/world/direction';
import { WorldInstance } from '@engine/world/instances';
import type { Item } from '@engine/world/items/item';
import type { Area } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { depart } from '@plugins/combat/core/departure';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { v4 } from 'uuid';
import { type RandomEvent, eventOver, eventStays, isFree, mayBeVisited } from './events';
import { SMOKE_SOUND, puffOfSmoke } from './smoke';
import { appears, tileBeside, vanish, visitorTicks, whileThere } from './visitors';

/**
 * The rooms some random events take a player to. They stay until they have done what is wanted of them, over a logout too, and come
 * back to the tile they were taken from (Jagex's article, 2 November 2006): that tile is in their save for as long as they are away.
 * Their combat, skills, quest, pack, armour, prayer and magic tabs are shut meanwhile, as recorded in OSRS and as Lost City 377 shuts
 * them (`~macro_events_hide_tabs`), so nothing can be dropped there, nor a teleport cast.
 *
 * UNVERIFIED (MR-50): how a player is taken: that whoever takes them comes in a puff of smoke, says so, and casts, as the genie does
 * to one he throws away. OSRS asks first, since 2014. A film of any of them would settle it.
 *
 * UNVERIFIED (MR-51): that everybody has a room to themselves, where OSRS's are shared; that one who logs out begins again when they
 * are back; and that one who dies there, of poison say, loses nothing and is back where they were taken from. A film of two players in
 * a room, or of a login in one, would settle the first two.
 */
export interface Room {
    /** The event's name, and what a save knows the room by. */
    key: string;
    /** Who comes for the player, and what he says as he takes them. */
    taker: { npc: string; says: (player: Player) => string };
    /** Where the player lands, and the tiles they may stand on. */
    lands: Position;
    bounds: Area;
    /** Who is there, the host first: his ticks are the room's. */
    cast: { npc: string; at: Position; face: Direction }[];
    /** All that happens there. The player goes back when it is done, and has what it gives once they are. */
    plays: (stay: Stay) => Promise<Gift>;
}

/** What a player gets for it, given as they stand where they were taken from again. */
export type Gift = (player: Player) => void;

/** Things for the pack, or at their feet when there is no room. */
export const things =
    (...items: Item[]): Gift =>
    player =>
        items.forEach(item => giveOrDrop(player, item));

/** A player's stay in a room. */
export interface Stay {
    readonly player: Player;
    readonly host: Npc;
    readonly cast: readonly Npc[];
    /** The room's ticks. They end with the stay, by a rejection. */
    ticks: (count: number) => Promise<void>;
    /** Waits for something the player does. It ends with the stay as well. */
    until: <T>(asked: Promise<T>) => Promise<T>;
}

/** What the save keeps while a player is away. */
interface Away {
    room: string;
    from: [x: number, y: number, level: number];
}
const SAVED = 'randomEventRoom';
const awayOf = (player: Player): Away | undefined => player.savedMetadata[SAVED];

const rooms = new Map<string, Room>();
const stays = new WeakMap<Player, OpenStay>();

/** The tabs that shut, by Lost City's list: friends, ignores, logout and options stay. */
const SHUT = [
    SidebarTab.COMBAT,
    SidebarTab.SKILL,
    SidebarTab.QUEST,
    SidebarTab.INVENTORY,
    SidebarTab.EQUIMENT,
    SidebarTab.PRAYER,
    SidebarTab.MAGIC,
    SidebarTab.EMOTES,
    SidebarTab.MUSIC,
];

const OVER = 'The stay is over';

class OpenStay implements Stay {
    public cast: Npc[] = [];
    private readonly hold: Hold;
    private readonly tabs = new Map<SidebarTab, number | null>();
    private readonly notAtLogout: () => void;
    private end: (reason: string) => void = () => undefined;
    private readonly ended: Promise<never>;
    private open = true;

    public constructor(
        public readonly player: Player,
        private readonly room: Room,
    ) {
        this.ended = new Promise<never>((_, reject) => {
            this.end = reject;
        });
        this.ended.catch(() => undefined);
        player.instance = new WorldInstance(`room:${player.username}:${v4()}`);
        player.teleport(room.lands.copy());
        player.refreshChunks();
        this.hold = player.lock.hold('room', { bounds: room.bounds });
        // Their save keeps them here; whoever is here goes with them
        this.notAtLogout = player.onLogout(() => this.close());
        stays.set(player, this);
    }

    public get host(): Npc {
        return this.cast[0];
    }

    public ticks(count: number): Promise<void> {
        return this.until(visitorTicks(this.host, count));
    }

    public until<T>(asked: Promise<T>): Promise<T> {
        return Promise.race([asked, this.ended]);
    }

    public async run(): Promise<void> {
        const { player, room } = this;
        for (const { npc, at, face } of room.cast) {
            this.cast.push(await activeWorld.spawnNpc(npc, at.copy(), face, 0, player.instance, { respawn: false }));
        }
        if (!this.open) {
            return;
        }
        await this.ticks(1);
        // After the login's own, for one who logs in here
        this.shutTabs();
        while (!isFree(player)) {
            await this.ticks(1);
        }
        const gift = await room.plays(this);
        this.goBack();
        gift(player);
    }

    /** Back to the tile they were taken from, with everything as it was. */
    private goBack(): void {
        const { player } = this;
        const from = awayOf(player)?.from ?? [player.position.x, player.position.y, player.position.level];
        this.letGo();
        player.teleport(new Position(...from));
        player.refreshChunks();
        player.stopAnimation();
        player.playSound(SMOKE_SOUND.comes);
    }

    /** The player is in the world again, and the event over; where they stand is for whoever moves them. */
    public letGo(): void {
        const { player } = this;
        this.close();
        delete player.savedMetadata[SAVED];
        player.interfaceState.closeAllSlots();
        this.tabs.forEach((widget, tab) => player.setSidebarWidget(tab, widget));
        // Which leaves the room empty, and its people with it
        player.instance = activeWorld.globalInstance;
        eventOver(player);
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
        this.cast.filter(npc => npc.exists).forEach(npc => npc.despawn());
    }

    private shutTabs(): void {
        for (const tab of SHUT) {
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

const enter = (player: Player, room: Room): void => whileThere(new OpenStay(player, room).run());

/** human_castteleport */
const CASTS = 714;

/** He says his word, and has the player away as soon as nothing keeps them: a trade or a bank is let finish first. */
const takes = async (player: Player, room: Room, beside: Position): Promise<void> => {
    const visit = await appears(player, beside, room.taker.npc, true);
    visit.over = true;
    visit.done = true;
    const { npc } = visit;
    npc.face(player, false, false);
    npc.say(room.taker.says(player));
    player.playSound(SMOKE_SOUND.comes);
    await visitorTicks(npc, 2);
    while (mayBeVisited(player) && !isFree(player)) {
        await visitorTicks(npc, 1);
    }
    if (!mayBeVisited(player)) {
        eventOver(player);
        vanish(visit);
        return;
    }
    npc.playAnimation(CASTS);
    const arrived = depart(player);
    try {
        await player.delayManager.scriptDelay(1).finally(() => vanish(visit));
        if (!mayBeVisited(player)) {
            eventOver(player);
            return;
        }
        const { x, y, level } = player.position;
        const away: Away = { room: room.key, from: [x, y, level] };
        player.savedMetadata[SAVED] = away;
        puffOfSmoke(player.instance, player.position);
        enter(player, room);
    } finally {
        arrived();
    }
};

/** A room's event: whoever takes a player there comes for them. */
export const roomEvent = (room: Room): RandomEvent => {
    rooms.set(room.key, room);
    return {
        key: room.key,
        general: true,
        begin: player => {
            const beside = tileBeside(player);
            if (!beside) {
                return false;
            }
            whileThere(takes(player, room, beside));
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
        enter(player, room);
        return;
    }
    delete player.savedMetadata[SAVED];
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
