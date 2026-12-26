import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { freeTileAround } from '@plugins/combat/core/squares';
import { showStage } from '@plugins/objects/staged-object';
import { Route, showJourney } from '@plugins/travel/ship';
import { logger } from '@runejs/common';
import { serverConfig } from '@server/game/game-server';
import { setCatch, setSailed } from './log-book';
import { type Condition, callOf } from './murphy-calls';
import {
    ABOUT,
    AMIDSHIPS,
    ASHORE,
    BY_MURPHY,
    HOLD,
    Murphy,
    NETS,
    PLANKS,
    TO_FLOODED,
    TO_WRECK,
    Thing,
    WRECKED,
    isInTheFlooded,
    isOnBoard,
} from './places';
import { clearStatus, showStatus } from './status';
import { swims } from './wreck';

/**
 * One trip of Murphy's trawler, from the pier to the pier or to the bottom: ten minutes, as Jagex's manual has it (article 1980, 16 October 2006). Lost City 377
 * (game_trawler) reckons it every five ticks: the water that came in, new leaks, the net, the fish.
 *
 * There is one boat, and one trip at a time: "Players wishing to play will have to wait ten minutes for the first trip to finish".
 *
 * UNVERIFIED (MF-171): how fast it leaks and how many leaks there are at once. Lost City calls its own odds a "complete guess". A film that shows a trip
 * from end to end, with its water, would settle them.
 * UNVERIFIED (MF-172): how often the net rips and how often a fish comes: Lost City's, the fish reckoned by its authors from one film (Yzu2wp2hJOw, 24 March 2007:
 * 1,697 fish, twenty for each). The same film would settle both.
 */
const JOURNEY = 20;
/** Lost City's queue for the boat's clock, 33, and the tick it is run in. */
const BEGINS_AFTER = 34;
const RECKONED_EVERY = 5;
export const RECKONINGS = 200;
const RECKONINGS_A_MINUTE = 20;

/** From here on everybody is in the flooded boat, until there is no more water at all; and here it sinks. */
export const FLOODS_AT = 30;
export const SINKS_AT = 100;

const MOST_LEAKS = 9;
export const mostLeaks = (crew: number): number => Math.min(3 * crew + 1, serverConfig?.fishingTrawlerMostLeaks ?? MOST_LEAKS);
const leaksOnceIn = (crew: number): number => Math.max(Math.floor(32 / crew), 2);
const NET_RIPS_ONCE_IN = 16;
const A_FISH_ONCE_IN = 10;
const MURPHY_FEELS_ONCE_IN = 5;
const Feeling = { weeps: 860, cheers: 862 };

const LEAK_SOUND = 'rs:sound/leak';
const HEARD = 5;
/** How long a thing stays as it was made, if nobody puts it back: longer than a trip. */
const STAYS = RECKONINGS * RECKONED_EVERY + BEGINS_AFTER;

const once = (in_: number): boolean => randomBetween(0, in_ - 1) === 0;

export class Trip {
    private static current: Trip | null = null;
    /** The trip under way, if there is one. */
    public static get underWay(): Trip | null {
        return Trip.current;
    }

    private readonly crew = new Map<Player, () => void>();
    private readonly leaks = new Set<number>();
    private water = 0;
    private fish = 0;
    private reckonings = 0;
    private ripped = false;
    private flooded = false;

    /** Casts off with these players. The boat is seen to be whole as they come. */
    public static start(players: Player[]): Trip {
        const trip = new Trip();
        Trip.current = trip;
        players.forEach(player => trip.embark(player));
        void trip.run().catch(error => {
            logger.error("The Fishing Trawler's trip broke off.");
            logger.error(error);
            [...trip.crew.keys()].forEach(player => trip.lands(player, BY_MURPHY, 0));
            trip.isOver();
        });
        return trip;
    }

    public get condition(): Condition {
        return {
            water: this.water,
            fish: this.fish,
            ripped: this.ripped,
            minutesLeft: Math.floor((RECKONINGS - this.reckonings) / RECKONINGS_A_MINUTE),
        };
    }

    public has(player: Player): boolean {
        return this.crew.has(player);
    }

    public get players(): Player[] {
        return [...this.crew.keys()];
    }

    /** Which plank a leak is in, whichever boat it is seen in. */
    public leaksAt({ x, y }: { x: number; y: number }): number | undefined {
        const plank = PLANKS.findIndex(each => each.y === y && (each.x === x || each.x + TO_FLOODED === x));
        return this.leaks.has(plank) ? plank : undefined;
    }

    public get netIsRipped(): boolean {
        return this.ripped;
    }

    public mendLeak(plank: number): void {
        this.leaks.delete(plank);
        this.showPlank(plank, Thing.mended);
        if (once(MURPHY_FEELS_ONCE_IN)) {
            this.murphy?.playAnimation(Feeling.cheers);
        }
    }

    public mendNet(): void {
        this.ripped = false;
        this.showNet(Thing.nets);
    }

    /** A bucket of water over the side, or into a bucket: one less in the boat. */
    public bail(): void {
        this.water = Math.max(0, this.water - 1);
    }

    /** Off the boat by a way of their own (a teleport, a log out), or by its end. */
    public leave(player: Player): void {
        const offLogout = this.crew.get(player);
        if (offLogout) {
            offLogout();
            this.crew.delete(player);
            player.awayFrom = null;
            clearStatus(player);
            player.camera.reset();
        }
    }

    /** Into the water, by themselves or with the ship. */
    public goesUnder(player: Player): void {
        const { x, y, level } = player.position;
        const beside = new Position(x + (isInTheFlooded(player) ? -TO_WRECK : TO_WRECK), y, HOLD);
        this.leave(player);
        player.interfaceState.closeAllSlots();
        swims(player, level === HOLD ? beside : (freeTileAround(player, WRECKED, 0, ABOUT) ?? WRECKED.copy()));
    }

    private embark(player: Player): void {
        this.crew.set(
            player,
            player.onLogout(() => this.leave(player)),
        );
        setSailed(player);
        // Whatever takes them out of the world finds them ashore again, the server's end too
        player.awayFrom = ASHORE.copy();
        player.interfaceState.closeAllSlots();
        player.teleport(freeTileAround(player, AMIDSHIPS, 0, ABOUT) ?? AMIDSHIPS.copy());
        void this.goesOut(player);
    }

    private async goesOut(player: Player): Promise<void> {
        clearStatus(player);
        if (!(await atSea(player, Route.TRAWLER_OUT)) || !this.has(player)) {
            return;
        }
        player.interfaceState.openWidget(HOW_TO_PLAY, { slot: 'screen' });
        showStatus(player, this.condition);
        rocks(player);
    }

    private async run(): Promise<void> {
        await activeWorld.ticks(BEGINS_AFTER);
        while (this.reckonings < RECKONINGS) {
            for (let tick = 0; tick < RECKONED_EVERY; tick++) {
                await activeWorld.ticks(1);
                this.players.filter(player => !isOnBoard(player)).forEach(player => this.leave(player));
            }
            if (this.crew.size === 0) {
                break;
            }
            this.reckonings++;
            if (this.reckonings === RECKONINGS) {
                await this.comesHome();
                break;
            }
            this.reckon();
            if (this.water >= SINKS_AT) {
                this.players.forEach(player => this.goesUnder(player));
                break;
            }
            this.players.forEach(player => showStatus(player, this.condition));
        }
        this.isOver();
    }

    private reckon(): void {
        const crew = this.crew.size;
        const call = callOf(this.condition, this.reckonings % RECKONINGS_A_MINUTE === 0);
        if (call) {
            this.murphy?.say(call);
        }
        this.water += this.leaks.size;
        for (const plank of PLANKS.keys()) {
            if (this.leaks.size < mostLeaks(crew) && !this.leaks.has(plank) && once(leaksOnceIn(crew))) {
                this.springs(plank);
            }
        }
        if (this.water >= SINKS_AT) {
            return;
        }
        if (this.flooded ? this.water < 1 : this.water >= FLOODS_AT) {
            this.crossOver();
        }
        if (!this.ripped && once(NET_RIPS_ONCE_IN)) {
            this.ripped = true;
            this.showNet(Thing.rippedNets);
            this.players.forEach(player => player.sendMessage('The net has ripped!'));
        }
        if (!this.ripped) {
            this.fish += Array.from({ length: crew }, () => once(A_FISH_ONCE_IN)).filter(Boolean).length;
        }
    }

    private springs(plank: number): void {
        this.leaks.add(plank);
        this.showPlank(plank, Thing.leak);
        const { x, y } = PLANKS[plank];
        const { globalInstance } = activeWorld;
        for (const boat of [0, TO_FLOODED]) {
            activeWorld.playLocationSound(new Position(x + boat, y, HOLD), globalInstance.instanceId, LEAK_SOUND, 1, HEARD);
        }
        if (once(MURPHY_FEELS_ONCE_IN)) {
            this.murphy?.playAnimation(Feeling.weeps);
        }
    }

    /** Everybody to the same tile of the other boat, whose hold has water in it, or has none any more. */
    private crossOver(): void {
        this.flooded = !this.flooded;
        for (const player of this.players) {
            const { x, y, level } = player.position;
            player.interfaceState.closeAllSlots();
            player.walkingQueue.clear();
            player.teleport(new Position(x + (this.flooded ? TO_FLOODED : -TO_FLOODED), y, level));
        }
    }

    /** The boat is not free for others before the last of them is off it. */
    private async comesHome(): Promise<void> {
        const share = Math.floor(this.fish / this.crew.size);
        await Promise.all(
            this.players.map(player => {
                player.sendMessage('Murphy turns the boat towards shore.');
                player.interfaceState.closeAllSlots();
                return this.sailsHome(player, share);
            }),
        );
    }

    private async sailsHome(player: Player, share: number): Promise<void> {
        // Theirs from here on, whatever becomes of them on the way
        setCatch(player, share);
        player.awayFrom = BY_MURPHY.copy();
        if (await atSea(player, Route.TRAWLER_HOME)) {
            this.lands(player, BY_MURPHY, ABOUT);
        }
    }

    private lands(player: Player, where: Position, about: number): void {
        this.leave(player);
        player.interfaceState.closeAllSlots();
        player.teleport(freeTileAround(player, where, 0, about) ?? where.copy());
    }

    /** The boat is mended for the next. A mended leak stays to be seen until its time is over. */
    private isOver(): void {
        this.leaks.forEach(plank => this.showPlank(plank, Thing.plank));
        if (this.ripped) {
            this.showNet(Thing.nets);
        }
        if (Trip.current === this) {
            Trip.current = null;
        }
    }

    private get murphy(): Npc | undefined {
        const key = this.flooded ? Murphy.flooded : Murphy.dry;
        return activeWorld.npcList.find(npc => npc?.exists && npc.key === key) ?? undefined;
    }

    private showPlank(plank: number, as: number): void {
        const { x, y } = PLANKS[plank];
        inBothBoats(x, y, HOLD, [Thing.plank], as);
    }

    private showNet(as: readonly number[]): void {
        NETS.forEach(({ x, y }, half) => inBothBoats(x, y, HOLD + 1, Thing.nets, as[half]));
    }
}

/** The lines of how to play, before the first leak. */
const HOW_TO_PLAY = 368;

/** The boat rolls and pitches (Lost City's two `cam_shake`), until the camera is given back. */
const rocks = (player: Player): void => {
    player.camera.shake('pitch', 0, 20, 4);
    player.camera.shake('height', 0, 20, 5);
};

/** The ship's journey over the game, and the player held meanwhile. False for one who left on the way. */
const atSea = async (player: Player, route: number): Promise<boolean> => {
    showJourney(player, route);
    try {
        await player.delayManager.scriptDelay(JOURNEY);
    } catch {
        return false;
    }
    player.interfaceState.closeAllSlots();
    return true;
};

/** Shows a thing of the boat as another, in the dry and in the flooded one. */
const inBothBoats = (x: number, y: number, level: number, originals: readonly number[], as: number): void => {
    for (const boat of [0, TO_FLOODED]) {
        const chunk = activeWorld.chunkManager.getChunkForWorldPosition(new Position(x + boat, y, level));
        const original = [...chunk.filestoreLandscapeObjects.values()].find(
            object => object.x === x + boat && object.y === y && object.level === level && originals.includes(object.objectId),
        );
        if (original) {
            void showStage(activeWorld.globalInstance, original, as, STAYS);
        }
    }
};
