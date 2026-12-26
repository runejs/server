import type { Socket } from 'net';
import type { InterfaceState } from '@engine/interface/interface-state';
import type { ManualTickDriver } from '@engine/world/tick-driver';
import type { World } from '@engine/world/world';
import type { ClientProcess } from './client/client-process';

import { type Advance, type Clock, type Observation, type Until, type UntilOptions, advanceUntil } from './clock';
import type { Look } from './player';
import { WindowWatch, asTheWorldsTick, clientWindows } from './util/window-faults';

export type { Advance, Observation, Until, UntilOptions } from './clock';

interface ClientTickResult {
    gameStatus: number;
    inGame: boolean;
    loops: number;
    error: string | null;
    tick: number;
    bytesSent: number;
    bytesReceived: number;
    extraLoops: number;
    observations: Observation[];
}

const LOOPS_PER_SERVER_TICK = 30;
const IO_WAIT_TIMEOUT_MS = 15000;

/**
 * A client the clock steps: its command channel and the socket the server holds for its player, once logged in.
 */
export interface ClientLink {
    client: ClientProcess;
    socket: () => Socket | null;
    /** What the server has open for the player, to hold the client's windows against; null while they are not in the world. */
    windows?: () => InterfaceState | null;
}

/**
 * The lockstep clock: one server tick, then every client's loops, each paced by the bytes the server has
 * written to it and the bytes the server has read back. Observations come from the first client, the scene's
 * player; the others' latest are kept for a scene that wants both sides of an exchange.
 */
export class Lockstep implements Clock {
    /**
     * The world, its driver and the clients, until the scene is destroyed. A test file keeps its clocks alive in
     * its hooks' closures until the file ends, so a destroyed scene's clock must let go of its world.
     */
    private wiring: { world: World; tickDriver: ManualTickDriver; links: ClientLink[] } | null;
    /**
     * The observations of every client from the last step, in client order.
     */
    public lastObservations: Observation[][] = [];
    private readonly watches = new Map<ClientLink, WindowWatch>();

    public constructor(world: World, tickDriver: ManualTickDriver, clients: ClientLink | ClientLink[]) {
        this.wiring = { world, tickDriver, links: Array.isArray(clients) ? clients : [clients] };
    }

    /**
     * Lets go of the world and the clients; the scene calls it on destroy. The clock cannot be used after.
     */
    public release(): void {
        this.wiring = null;
        this.lastObservations = [];
        this.watches.clear();
    }

    private get live(): { world: World; tickDriver: ManualTickDriver; links: ClientLink[] } {
        if (!this.wiring) {
            throw new Error('This scene has been destroyed; its clock cannot be used.');
        }
        return this.wiring;
    }

    private get world(): World {
        return this.live.world;
    }

    private get tickDriver(): ManualTickDriver {
        return this.live.tickDriver;
    }

    private get links(): ClientLink[] {
        return this.live.links;
    }

    /** Goes on without a client that is no longer there to be stepped. */
    public forget(client: ClientProcess): void {
        const { links } = this.live;
        const index = links.findIndex(link => link.client === client);
        if (index !== -1) {
            links.splice(index, 1);
        }
    }

    /** Steps this client with the others from now on. */
    public follow(link: ClientLink): void {
        this.live.links.push(link);
    }

    public get tick(): number {
        return this.world.currentTick;
    }

    public async advance(ticks: number = 1): Promise<Advance> {
        const observations: Observation[] = [];
        for (let i = 0; i < ticks; i++) {
            observations.push(...(await this.step()));
        }
        return { tick: this.world.currentTick, observations };
    }

    /**
     * Advances, returning every client's observations in client order rather than the first's alone.
     */
    public async advanceAll(ticks: number = 1): Promise<Observation[][]> {
        const all: Observation[][] = this.links.map(() => []);
        for (let i = 0; i < ticks; i++) {
            await this.step();
            this.lastObservations.forEach((observations, index) => all[index].push(...observations));
        }
        return all;
    }

    /**
     * One tick, with the first client's thirty loops split into `slices` equal parts and `between` called after each:
     * for frames inside a tick, such as a glide that the client interpolates cycle by cycle. Other clients take
     * their loops in one go. Lockstep holds as in `advance`.
     */
    public async advanceInSlices(slices: number, between: (slice: number) => Promise<void>): Promise<Advance> {
        if (slices < 1 || LOOPS_PER_SERVER_TICK % slices !== 0) {
            throw new Error(`A tick's ${LOOPS_PER_SERVER_TICK} loops do not split into ${slices} equal slices.`);
        }
        for (const link of this.links) {
            const { bytesSent } = await link.client.call<{ bytesSent: number }>('status', {});
            await this.awaitServerReceived(link, bytesSent);
        }
        await asTheWorldsTick(() => this.tickDriver.advance(1));
        this.lastObservations = [];
        const observations: Observation[] = [];
        const first = this.links[0];
        let bytesSent = 0;
        for (let slice = 1; slice <= slices; slice++) {
            const socket = first.socket();
            const result = await first.client.call<ClientTickResult>('tick', {
                loops: LOOPS_PER_SERVER_TICK / slices,
                awaitBytes: socket ? socket.bytesWritten : 0,
                serverTick: this.world.currentTick,
            });
            observations.push(...result.observations);
            bytesSent = result.bytesSent;
            await between(slice);
        }
        await this.awaitServerReceived(first, bytesSent);
        this.lastObservations.push(observations);
        for (let index = 1; index < this.links.length; index++) {
            const result = await this.clientStep(index);
            await this.awaitServerReceived(this.links[index], result.bytesSent);
            this.lastObservations.push(result.observations);
        }
        await this.watchAll();
        return { tick: this.world.currentTick, observations };
    }

    public until(options: UntilOptions): Promise<Until> {
        return advanceUntil(async () => {
            const observations = await this.step();
            return { tick: this.world.currentTick, observations };
        }, options);
    }

    /**
     * The client half of a step on its own: thirty loops with no server tick. Used before the player is in the
     * world, while the client is still starting up and logging in.
     */
    public async clientStep(index = 0): Promise<ClientTickResult> {
        const link = this.links[index];
        const socket = link.socket();
        return link.client.call<ClientTickResult>('tick', {
            loops: LOOPS_PER_SERVER_TICK,
            awaitBytes: socket ? socket.bytesWritten : 0,
            serverTick: this.world.currentTick,
        });
    }

    private async step(): Promise<Observation[]> {
        // A command between steps (a click, a walk, a line said) sends its bytes on the socket's own time; the tick
        // must not start before the server has read them, or a loaded machine lands the input a tick late
        for (const link of this.links) {
            const { bytesSent } = await link.client.call<{ bytesSent: number }>('status', {});
            await this.awaitServerReceived(link, bytesSent);
        }
        await asTheWorldsTick(() => this.tickDriver.advance(1));
        this.lastObservations = [];
        for (let index = 0; index < this.links.length; index++) {
            const result = await this.clientStep(index);
            await this.awaitServerReceived(this.links[index], result.bytesSent);
            this.lastObservations.push(result.observations);
        }
        await this.watchAll();
        return this.lastObservations[0] ?? [];
    }

    private async watchAll(): Promise<void> {
        for (const link of this.links) {
            await this.watchOf(link)?.afterTick(link.windows!());
        }
    }

    private watchOf(link: ClientLink): WindowWatch | null {
        if (!link.windows) {
            return null;
        }
        let watch = this.watches.get(link);
        if (!watch) {
            watch = new WindowWatch(() =>
                link.client.call<Look>('look', { radius: 0 }).then(
                    // A client that is not in the game shows none, and tells of none
                    ({ interfaces }: Partial<Look>) => (interfaces ? clientWindows(interfaces) : null),
                    () => null,
                ),
            );
            this.watches.set(link, watch);
        }
        return watch;
    }

    /** At the scene's end, while the clients are still there: whether they show what the server has open. */
    public async lookAtWindows(): Promise<void> {
        for (const link of this.wiring?.links ?? []) {
            await this.watchOf(link)?.atTheEnd(link.windows!());
        }
    }

    private awaitServerReceived(link: ClientLink, target: number): Promise<void> {
        const socket = link.socket();
        if (!socket || socket.bytesRead >= target) {
            return Promise.resolve();
        }
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                socket.off('data', check);
                reject(new Error(`Waited ${IO_WAIT_TIMEOUT_MS} ms for ${target} bytes from the client, have ${socket.bytesRead}.`));
            }, IO_WAIT_TIMEOUT_MS);
            const check = () => {
                if (socket.bytesRead >= target) {
                    clearTimeout(timer);
                    socket.off('data', check);
                    resolve();
                }
            };
            socket.on('data', check);
        });
    }
}
