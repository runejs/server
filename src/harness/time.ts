import type { Socket } from 'net';
import type { ManualTickDriver } from '@engine/world/tick-driver';
import type { World } from '@engine/world/world';
import type { ClientProcess } from './client/client-process';

import { type Advance, type Clock, type Observation, type Until, type UntilOptions, advanceUntil } from './clock';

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

    public constructor(world: World, tickDriver: ManualTickDriver, clients: ClientLink | ClientLink[]) {
        this.wiring = { world, tickDriver, links: Array.isArray(clients) ? clients : [clients] };
    }

    /**
     * Lets go of the world and the clients; the scene calls it on destroy. The clock cannot be used after.
     */
    public release(): void {
        this.wiring = null;
        this.lastObservations = [];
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

    public until(options: UntilOptions): Promise<Until> {
        return advanceUntil(async () => ({ tick: this.world.currentTick, observations: await this.step() }), options);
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
        await this.tickDriver.advance(1);
        this.lastObservations = [];
        for (let index = 0; index < this.links.length; index++) {
            const result = await this.clientStep(index);
            await this.awaitServerReceived(this.links[index], result.bytesSent);
            this.lastObservations.push(result.observations);
        }
        return this.lastObservations[0] ?? [];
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
