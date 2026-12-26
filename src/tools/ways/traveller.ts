import type { RunnableHooks } from '@engine/action/action-pipeline';
import npcPipe from '@engine/action/pipe/npc-interaction.action';
import objectPipe from '@engine/action/pipe/object-interaction.action';
import { findObject } from '@engine/config/config-handler';
import { type EquipmentSlot, equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { questMap } from '@engine/plugins/loader';
import type { Npc } from '@engine/world/actor/npc';
import { Player } from '@engine/world/actor/player/player';
import { skillDetails } from '@engine/world/actor/skills';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import type { ManualTickDriver } from '@engine/world/tick-driver';
import type { World } from '@engine/world/world';
import { CITY_DOOR, PIT } from '@plugins/minigames/tzhaar/pit-places';
import type { Tile } from '../dead-clicks/places';
import type { PlacedObject } from '../dead-clicks/walk';
import { isWay } from './options';

/** A click that may take somebody somewhere, and where they stand to make it. */
export type Way = { from: Tile; option: string } & ({ placed: PlacedObject } | { npc: Npc });

/** What a stand-in carries: the fares, and the tools some ways ask for. Nothing that the monks refuse on Entrana. */
const KIT: [item: string, amount: number][] = [
    ['rs:coins', 1_000_000],
    ['rs:rope', 1],
    ['rs:lit_candle', 1],
    ['rs:tinderbox', 1],
    ['rs:spade', 1],
    ['rs:shantay_pass', 20],
    ['rs:ecto_token', 1_000],
];
/** For an object that has to be cut, and for no conversation: the monks let no axe onto Entrana. */
const AXE = 'rs:rune_axe';
/** What they wear: boots for the mountains, and what the guilds of the cooks and the crafters ask for at their doors. */
const WORN: [slot: EquipmentSlot, item: string][] = [
    ['feet', 'rs:climbing_boots'],
    ['head', 'rs:chef_s_hat'],
    ['torso', 'rs:brown_apron'],
];
/** How long a way may take: a ship's crossing is the longest. */
const TICKS = 40;
/** For how many ticks somebody has stood still, with nothing on hand and nothing open, before they are taken to be done. */
const QUIET = 6;
/** How many travel at once. More is quicker, until the world's own ticks grow slow. */
const PARTY = 400;
/**
 * Where company changes what comes of a way, so that they go there one after another: two in the Fight Pit's waiting room are a round, and
 * are set down in the pit. From its grounds and up to its door in the city.
 */
const ALONE: Area[] = [{ ...PIT, h: CITY_DOOR.city.y - PIT.y + 1 }];
const goesAlone = ({ x, y, level }: Tile): boolean => ALONE.some(area => areaContains(area, new Position(x, y, level)));

/** Whether somebody may set out from there while others are on the way from where they are. */
export const maySetOut = (from: Tile, others: Tile[]): boolean => !goesAlone(from) || !others.some(goesAlone);

/** Who walks: with every quest the server has, or none, and at what level in every skill. */
export interface Walker {
    questsDone: boolean;
    level: number;
}
export const VETERAN: Walker = { questsDone: true, level: 99 };

/** How many answers are tried on one way: some conversations go round and round. */
const ANSWERS = 20;
/** The menus of the chatbox, by how many rows they have, from two on. */
const MENUS = [228, 230, 232, 234, 235];

/** What came of a way. */
export interface Outcome {
    /** Where it leads, one place for each answer: none if nowhere, or into a map copy of the player's own. */
    ends: Tile[];
    /** The first line it gave: why not, if it led nowhere. */
    said?: string;
}

/** One stand-in on one way. */
interface Trip {
    index: number;
    /** The row chosen in each menu, one after the other; the first row in any after that. */
    answers: number[];
    player: Player;
    /** How many rows each menu had that they were shown. */
    menus: number[];
    /** Whether this is the second click. */
    again: boolean;
    ticks: number;
    quiet: number;
    at: Tile;
}

/** The answers still to try after a trip: at each menu it went by with the first row, every other row. */
export const otherAnswers = (answers: number[], menus: number[]): number[][] =>
    menus.flatMap((rows, menu) =>
        menu < answers.length
            ? []
            : Array.from({ length: rows - 1 }, (_, row) => [...answers, ...Array(menu - answers.length).fill(0), row + 1]),
    );

/** What a client would be sent, for those who have none: most of the time goes into the login's packets otherwise. */
const UNSENT = new Proxy({} as Player['outgoingPackets'], { get: () => () => undefined });

const tileOf = ({ position: { x, y, level } }: Player): Tile => ({ x, y, level });
const tileInKey = ({ x, y, level }: Tile): string => `${x},${y},${level}`;
const samePlace = (one: Tile, other: Tile): boolean => one.x === other.x && one.y === other.y && one.level === other.level;

/**
 * Tries ways as a player does, through the engine's own pipes and the hooks' own handlers, in a world with nobody else in it: a
 * stand-in with a full purse, of level 99 and with every quest done that the server has, unless another {@link Walker} is asked for. Where
 * they stand when it is over is where the way leads.
 */
export class Traveller {
    private joined = 0;
    /** The tiles whose object has been taken off the map for a while, as one that opens is. */
    private readonly opened = new Set<string>();

    public constructor(
        private readonly world: World,
        private readonly driver: ManualTickDriver,
        private readonly walker = VETERAN,
    ) {
        const { globalInstance } = world;
        const hide = globalInstance.hideGameObject.bind(globalInstance);
        globalInstance.hideGameObject = object => {
            this.opened.add(tileInKey(object));
            hide(object);
        };
    }

    /** Whether the object there has opened, or gone some other way, for anybody so far. */
    public hasOpened({ object }: PlacedObject): boolean {
        return this.opened.has(tileInKey(object));
    }

    /** What comes of each way, by its place in the list. */
    public async try(ways: Way[]): Promise<Outcome[]> {
        const outcomes: Outcome[] = ways.map(() => ({ ends: [] }));
        const waiting = ways.map((_, index): { index: number; answers: number[] } => ({ index, answers: [] }));
        const tried = ways.map(() => 1);
        let next = 0;
        let trips: Trip[] = [];
        while (next < waiting.length || trips.length) {
            const setOut: Trip[] = [];
            const later: typeof waiting = [];
            while (next < waiting.length && trips.length + setOut.length < PARTY) {
                const { index, answers } = waiting[next++];
                const at = ways[index].from;
                const onTheWay = [...trips, ...setOut].map(trip => ways[trip.index].from);
                if (!maySetOut(at, onTheWay)) {
                    later.push({ index, answers });
                    continue;
                }
                const player = await this.standIn(at, 'placed' in ways[index]);
                player.sendMessage = async line => {
                    outcomes[index].said ??= String(line);
                    return true;
                };
                setOut.push({
                    index,
                    answers,
                    player,
                    menus: [],
                    again: false,
                    ticks: 0,
                    quiet: 0,
                    at,
                });
            }
            waiting.push(...later);
            // One tick to come into the world, before the click
            await this.tick();
            for (const { index, player } of setOut) {
                void this.click(player, ways[index]).catch(() => undefined);
            }
            const there: Trip[] = [];
            for (const trip of trips) {
                if (this.isUnderWay(trip)) {
                    there.push(trip);
                    continue;
                }
                const here = tileOf(trip.player);
                const way = ways[trip.index];
                const stayed = samePlace(here, way.from);
                const second = stayed && !trip.again ? this.secondClick(way, trip) : undefined;
                if (second) {
                    there.push(Object.assign(trip, { again: true, ticks: 0, quiet: 0 }));
                    void this.click(trip.player, second).catch(() => undefined);
                    continue;
                }
                if (trip.player.instance === this.world.globalInstance && !stayed) {
                    outcomes[trip.index].ends.push(here);
                }
                // Those who were asked something go again for each other answer: a captain may sail to several ports
                for (const answers of otherAnswers(trip.answers, trip.menus).slice(0, ANSWERS - tried[trip.index])) {
                    waiting.push({ index: trip.index, answers });
                    tried[trip.index]++;
                }
                this.leave(trip.player);
            }
            trips = [...there, ...setOut];
        }
        return outcomes;
    }

    /** A tick in which something failed was still a tick: a way that fails is one that leads nowhere. */
    private async tick(): Promise<void> {
        await this.driver.advance(1).catch(() => undefined);
    }

    private isUnderWay(trip: Trip): boolean {
        const { player } = trip;
        const { chatbox, screen, full } = player.interfaceState.widgetSlots;
        const busy =
            !!(chatbox || screen || full) || player.interaction.active || player.delayManager.isDelayed() || player.walkingQueue.moving();
        const here = tileOf(player);
        trip.quiet = busy || !samePlace(here, trip.at) ? 0 : trip.quiet + 1;
        trip.at = here;
        this.answer(trip);
        return ++trip.ticks < TICKS && trip.quiet < QUIET;
    }

    /**
     * What to click after a first click that led nowhere: a trapdoor that has been opened, or once more an object whose keeper
     * has been answered (the abbot, who takes a player into his order before they may climb his ladder).
     */
    private secondClick(way: Way, { menus, player }: Trip): Way | undefined {
        if (!('placed' in way)) {
            return undefined;
        }
        const { at } = way.placed;
        const { mods } = player.instance.getTileModifications(new Position(at.x, at.y, at.level));
        for (const object of mods.spawnedObjects) {
            const { name, options } = findObject(object.objectId) ?? {};
            const option = options?.map(each => each?.toLowerCase()).find(each => each && isWay(each, name ?? ''));
            if (option) {
                return { ...way, option, placed: { object, at } };
            }
        }
        return menus.length ? way : undefined;
    }

    private async standIn({ x, y, level }: Tile, hasAxe: boolean): Promise<Player> {
        const player = new Player(null!, null!, null!, this.joined, `ways-check-${this.joined++}`, '', true);
        player.metadata.clientFeatures = ~0;
        Object.defineProperty(player, 'outgoingPackets', { value: UNSENT });
        if (!this.world.registerPlayer(player)) {
            throw new Error('The world is full.');
        }
        await player.init();
        skillDetails.forEach((_, skill) => {
            player.skills.setExp(skill, player.skills.getExpForLevel(this.walker.level));
            player.skills.setLevel(skill, this.walker.level);
        });
        for (const questId of this.walker.questsDone ? Object.keys(questMap) : []) {
            const quest = player.getQuest(questId);
            quest.progress = 'complete';
            quest.complete = true;
        }
        // What the demo start hands out, a sword and armour among it
        player.inventory.clear(false);
        player.equipment.clear(false);
        for (const [item, amount] of KIT) {
            player.inventory.add({ itemId: gameId(item), amount }, false);
        }
        if (hasAxe) {
            player.inventory.add({ itemId: gameId(AXE), amount: 1 }, false);
        }
        for (const [slot, item] of WORN) {
            player.equipment.set(equipmentIndex(slot), { itemId: gameId(item), amount: 1 }, false);
        }
        player.interfaceState.closeAllSlots();
        // Nobody is watching their screen
        player.update = () => Promise.resolve();
        player.save = () => true;
        player.teleport(new Position(x, y, level));
        return player;
    }

    private async click(player: Player, way: Way): Promise<void> {
        let direct: RunnableHooks | null;
        if ('npc' in way) {
            direct = (await npcPipe[1](player, way.npc, way.npc.position, way.option)) as RunnableHooks | null;
        } else {
            const { object, at } = way.placed;
            direct = objectPipe[1](
                player,
                object,
                findObject(object.objectId)!,
                new Position(at.x, at.y, at.level),
                way.option,
                true,
            ) as RunnableHooks | null;
        }
        await Promise.all(
            (direct?.hooks ?? []).map(({ handler }: { handler?: (action: unknown) => unknown }) => handler?.(direct!.action)),
        );
    }

    /** Goes on with whatever box is open; if it is a menu, with this trip's answer to it. */
    private answer({ player, answers, menus }: Trip): void {
        const box = player.interfaceState.widgetSlots.chatbox;
        if (!box) {
            return;
        }
        let row = 0;
        if (MENUS.includes(box.widgetId)) {
            row = answers[menus.length] ?? 0;
            menus.push(MENUS.indexOf(box.widgetId) + 2);
        }
        // The child that was clicked: a menu's rows count from 1. Closed without one, a conversation is broken off
        player.interfaceState.closeWidget('chatbox', box.widgetId, 1 + row);
    }

    /** Out of the world as anybody who logs out: one who is still in the list of an instance is kept in memory, and there are thousands. */
    private leave(player: Player): void {
        player.interfaceState.closeAllSlots();
        player.logout();
    }
}
