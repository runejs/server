import type { Socket } from 'net';
import type { ManualTickDriver } from '@engine/world/tick-driver';
import type { World } from '@engine/world/world';
import type { ClientProcess } from './client/client-process';

export interface Observation {
    tick: number;
    type: string;
    [field: string]: unknown;
}

export interface Advance {
    tick: number;
    observations: Observation[];
}

export interface UntilOptions {
    observation: string;
    where?: Record<string, unknown>;
    maxTicks: number;
}

export interface Until extends Advance {
    matched: boolean;
    ticksElapsed: number;
}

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
 * The scene's clock. One `advance(1)` is one server tick and thirty client loop iterations, in lockstep:
 *
 * 1. the server ticks once;
 * 2. the client waits until every byte the server has written so far has arrived, then runs its thirty loops,
 *    reading that tick's output and sending whatever input it has;
 * 3. the server waits until every byte the client wrote has arrived and been handled, ready for the next tick.
 *
 * The server goes first so that after every `advance` the client's view and the server's truth describe the same
 * tick, and every observation carries the tick that produced it. Both waits are for delivery, never for time.
 * Given the same seed and the same inputs, both sides pass through exactly the same states in exactly the same
 * order, however fast or slow the machine is.
 */
export class Lockstep {
    public constructor(
        private readonly world: World,
        private readonly tickDriver: ManualTickDriver,
        private readonly client: ClientProcess,
        private readonly playerSocket: () => Socket | null,
    ) {}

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
     * Advances one tick at a time until an observation of the given type (and fields) appears, or the budget is
     * spent. `ticksElapsed` is the number that makes a good hard assertion afterwards.
     */
    public async until(options: UntilOptions): Promise<Until> {
        const observations: Observation[] = [];
        for (let elapsed = 1; elapsed <= options.maxTicks; elapsed++) {
            const stepObservations = await this.step();
            observations.push(...stepObservations);
            if (stepObservations.some(observation => matches(observation, options))) {
                return { matched: true, ticksElapsed: elapsed, tick: this.world.currentTick, observations };
            }
        }
        return { matched: false, ticksElapsed: options.maxTicks, tick: this.world.currentTick, observations };
    }

    /**
     * The client half of a step on its own: thirty loops with no server tick. Used before the player is in the
     * world, while the client is still starting up and logging in.
     */
    public async clientStep(): Promise<ClientTickResult> {
        const socket = this.playerSocket();
        return this.client.call<ClientTickResult>('tick', {
            loops: LOOPS_PER_SERVER_TICK,
            awaitBytes: socket ? socket.bytesWritten : 0,
            serverTick: this.world.currentTick,
        });
    }

    private async step(): Promise<Observation[]> {
        await this.tickDriver.advance(1);
        const result = await this.clientStep();
        await this.awaitServerReceived(result.bytesSent);
        return result.observations;
    }

    private awaitServerReceived(target: number): Promise<void> {
        const socket = this.playerSocket();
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

const matches = (observation: Observation, options: UntilOptions): boolean => {
    if (observation.type !== options.observation) {
        return false;
    }
    if (!options.where) {
        return true;
    }
    return Object.entries(options.where).every(([key, value]) => observation[key] === value);
};
