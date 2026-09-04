import { v4 } from 'uuid';

import { logger } from '@runejs/common';

import type { ActionStrength } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { schedule } from '@engine/world/task';
import { World } from '@engine/world/world';

export type TaskSessionData = { [key: string]: any };

export interface TaskDetails<T> {
    actor: Actor;
    player: Player | undefined;
    npc: Npc | undefined;
    actionData: T;
    session: TaskSessionData;
}

export interface HookTask<T = any> {
    canActivate?: <Q = T>(task: TaskExecutor<Q>, iteration?: number) => boolean | Promise<boolean>;
    activate: <Q = T>(task: TaskExecutor<Q>, iteration?: number) => void | undefined | boolean | Promise<void | undefined | boolean>;
    onComplete?: <Q = T>(task: TaskExecutor<Q>, iteration?: number) => void | Promise<void>;
    delay?: number; // # of ticks before execution
    delayMs?: number; // # of milliseconds before execution, rounded up to whole ticks
    interval?: number; // # of ticks between loop intervals (defaults to single run task)
    intervalMs?: number; // # of milliseconds between loop intervals, rounded up to whole ticks (defaults to single run task)
}

const millisToTicks = (millis: number): number => Math.max(1, Math.ceil(millis / World.TICK_LENGTH));

// T = current action info (ButtonAction, MoveItemAction, etc)
export class TaskExecutor<T> {
    public readonly taskId = v4();
    public readonly strength: ActionStrength;
    public running: boolean = false;
    public session: TaskSessionData = {}; // a session store to use for the lifetime of the task

    private iteration: number = 0;

    public constructor(
        public readonly actor: Actor,
        public readonly task: HookTask<T>,
        public readonly hook: ActionHook,
        public readonly actionData: T,
    ) {
        this.strength = this.hook.strength || 'normal';
    }

    public async run(): Promise<void> {
        this.running = true;

        const delayTicks = this.delayTicks;
        if (delayTicks > 0) {
            await schedule(delayTicks);
        }

        const intervalTicks = this.intervalTicks;
        if (intervalTicks > 0) {
            // Looping execution task: runs at once, then again every `intervalTicks` until it declines to continue
            while (await this.execute()) {
                await schedule(intervalTicks);
            }
        } else {
            // Single execution task
            await this.execute();
        }

        if (this.running) {
            await this.stop();
        }
    }

    public async execute(): Promise<boolean> {
        if (!this.actor) {
            // Actor destroyed, cancel the task
            return false;
        }

        if (!(await this.canActivate())) {
            // Unable to activate the task, cancel
            return false;
        }

        if (this.actor.actionPipeline.paused) {
            // Action paused, continue loop if applicable
            return true;
        }

        if (!this.running) {
            // Task no longer running, cancel execution
            return false;
        }

        try {
            const response = await this.task.activate(this, this.iteration++);
            return typeof response === 'boolean' ? response : true;
        } catch (error) {
            logger.error(`Error executing action task`);
            logger.error(error);
            return false;
        }
    }

    public async canActivate(): Promise<boolean> {
        if (!this.valid) {
            return false;
        }

        if (!this.task.canActivate) {
            return true;
        }

        try {
            return this.task.canActivate(this, this.iteration);
        } catch (error) {
            logger.error(`Error calling action canActivate`, this.task);
            logger.error(error);
            return false;
        }
    }

    public async stop(): Promise<void> {
        this.running = false;

        if (this.task?.onComplete) {
            await this.task.onComplete(this, this.iteration);
        }
    }

    public getDetails(): TaskDetails<T> {
        return {
            actor: this.actor,
            player: isPlayer(this.actor) ? this.actor : undefined,
            npc: isNpc(this.actor) ? this.actor : undefined,
            actionData: this.actionData,
            session: this.session,
        };
    }

    public get valid(): boolean {
        return !!this.task?.activate && !!this.actionData;
    }

    private get delayTicks(): number {
        if (this.task.delayMs !== undefined) {
            return millisToTicks(this.task.delayMs);
        }

        return this.task.delay || 0;
    }

    private get intervalTicks(): number {
        if (this.task.intervalMs !== undefined) {
            return millisToTicks(this.task.intervalMs);
        }

        return this.task.interval || 0;
    }
}
