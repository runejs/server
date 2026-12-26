import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { PASS } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { type Arena, openArena } from '@engine/world/arena';
import type { Direction } from '@engine/world/direction';
import type { WorldItem } from '@engine/world/items/world-item';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { CIRCLE, CIRCLE_LIES, CLOSING_PORTAL, LOOKS, type Name, PORTAL } from './scenes';
import { SIGIL } from './stages';
import { walksBy } from './steps';

/**
 * The demon's throne room as each player has it, made anew every time they come in while the wizards are there (six copies in the two
 * recordings, and never anybody else in one): who stands in it, and what they and the demon change in it.
 */
const LEVEL = 2;
const MIDDLE = { x: 2720, y: 4900 };
const COMES_IN = new Position(2720, 4884, LEVEL);
export const BEFORE_THE_DOOR = new Position(2721, 4911, 0);

/** Where each is found, and how far they stroll from there: they are seen all over the room. */
const AT_FIRST: Record<Name, { x: number; y: number }> = {
    denath: { x: 2720, y: 4909 },
    patrick: { x: 2718, y: 4893 },
    eric: { x: 2717, y: 4890 },
    jennifer: { x: 2723, y: 4898 },
    matthew: { x: 2722, y: 4900 },
    tanya: { x: 2714, y: 4903 },
    dave: { x: 2719, y: 4899 },
    badden: { x: 2714, y: 4897 },
    reen: { x: 2719, y: 4910 },
    golem: { x: 2720, y: 4903 },
};
const STROLLS = 5;
/** Denath has his circle to prepare, at the head of the room. */
const STROLLS_LITTLE = 1;

/** Two standards by the throne, which the copy has and the room by itself has not. */
const STANDARDS = [
    { x: 2717, y: 4912, orientation: 3 },
    { x: 2723, y: 4912, orientation: 0 },
];
const STANDARD = { objectId: 10253, type: 11, level: LEVEL };

export type Places = Partial<Record<Name, { x: number; y: number }>>;

export const onFloor = ({ x, y }: { x: number; y: number }): Position => new Position(x, y, LEVEL);

export class Room {
    private readonly cast = new Map<Name, Npc>();
    private portal: LandscapeObject | null = null;
    public demon: Npc | null = null;

    public constructor(
        public readonly player: Player,
        public readonly arena: Arena,
    ) {
        for (const standard of STANDARDS) {
            arena.instance.spawnGameObject({ ...STANDARD, ...standard });
        }
    }

    public get isOpen(): boolean {
        return this.arena.open;
    }

    public has(name: Name): boolean {
        return !!this.cast.get(name)?.exists;
    }

    public get(name: Name): Npc | undefined {
        return this.cast.get(name);
    }

    public get everybody(): [Name, Npc][] {
        return [...this.cast].filter(([, npc]) => npc.exists);
    }

    /** As a cutscene's cast. */
    public get asCast(): Record<string, Npc> {
        return Object.fromEntries(this.everybody);
    }

    public async comes(name: Name, at: { x: number; y: number } = AT_FIRST[name], face: Direction = 'SOUTH'): Promise<Npc> {
        const strolls = name === 'denath' ? STROLLS_LITTLE : STROLLS;
        const npc = await activeWorld.spawnNpc(LOOKS[name][0], onFloor(at), face, strolls, this.arena.instance, { respawn: false });
        this.cast.set(name, npc);
        return npc;
    }

    public leaves(name: Name): void {
        const npc = this.cast.get(name);
        this.cast.delete(name);
        if (npc?.exists) {
            npc.despawn();
        }
    }

    /** Off to their places in the circle, a tile a tick, there to stay. */
    public takePlaces(places: Places): void {
        for (const [name, npc] of this.everybody) {
            const place = places[name];
            if (place) {
                npc.haltRandomMovement();
                walksBy(npc, [[place.x, place.y]]);
            }
        }
    }

    /** Whoever is not there yet as the words begin is there with them (572 t1334, 3333 t2412 to 2421). */
    public stand(places: Places): void {
        for (const [name, npc] of this.everybody) {
            const place = places[name];
            if (!place) {
                continue;
            }
            npc.haltRandomMovement();
            npc.walkingQueue.clear();
            if (npc.position.x !== place.x || npc.position.y !== place.y) {
                npc.teleport(onFloor(place));
            }
            npc.face(onFloor(MIDDLE), false);
        }
    }

    public strollAgain(): void {
        for (const [, npc] of this.everybody) {
            npc.resumeWandering();
        }
    }

    /** A sigil on the floor where one of them has gone from, until it is picked up. */
    public laySigil(at: { x: number; y: number }): WorldItem {
        return this.arena.instance.spawnWorldItem({ itemId: gameId(SIGIL), amount: 1 }, onFloor(at), { owner: this.player });
    }

    public drawCircle(): void {
        const { id, at } = CIRCLE;
        const { instance } = this.arena;
        const circle: LandscapeObject = { objectId: id, ...at, level: LEVEL, type: 10, orientation: 0 };
        instance.spawnGameObject(circle);
        void activeWorld.ticks(CIRCLE_LIES).then(() => this.isOpen && instance.despawnGameObject(circle));
    }

    /** The portal as it closes, and the open one once more when the demon has come through. */
    public showPortal(isClosing: boolean): void {
        const { instance } = this.arena;
        const { object } = activeWorld.findObjectAtLocation(this.player, PORTAL.id, onFloor(PORTAL.at));
        if (isClosing && !this.portal && object) {
            instance.hideGameObject(object);
            this.portal = { ...object, objectId: CLOSING_PORTAL } as LandscapeObject;
            instance.spawnGameObject(this.portal);
            this.open = object;
        } else if (!isClosing && this.portal && this.open) {
            instance.despawnGameObject(this.portal);
            instance.showGameObject(this.open);
            this.portal = null;
        }
    }
    private open: LandscapeObject | null = null;
}

const rooms = new WeakMap<Player, Room>();

/** The room the player is in, while the wizards are there. */
export const roomOf = (player: Player): Room | undefined => {
    const room = rooms.get(player);
    return room?.isOpen ? room : undefined;
};

export const opensRoom = (player: Player, entrance: Position = COMES_IN): Room => {
    const arena = openArena(player, {
        around: onFloor(MIDDLE),
        entrance: entrance.copy(),
        radiusChunks: 2,
        returnTo: BEFORE_THE_DOOR.copy(),
        death: 'ordinary',
    });
    const room = new Room(player, arena);
    rooms.set(player, room);
    return room;
};

/** One of the four who were fetched is there, if the player is there to see it. */
export const arrivesInRoom = (player: Player, name: Name): void => {
    const room = roomOf(player);
    if (room && !room.has(name)) {
        void room.comes(name);
    }
};

/** A talk for one who stands in the room, and for nobody of the same name elsewhere. */
export const inRoom =
    (name: Name, talks: (room: Room, npc: Npc) => unknown): npcInteractionActionHandler =>
    ({ player, npc }) => {
        const room = roomOf(player);
        return room && room.get(name) === npc ? (talks(room, npc) as Promise<void>) : PASS;
    };
