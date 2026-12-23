import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { isPlayer } from '@engine/world/actor/util';
import { logger } from '@runejs/common';

/** A tick is 600 ms. One this long has kept every player waiting for the next. */
export const SLOW_TICK_MS = 1000;
/** How long further slow ticks are only counted after one is written down, in ticks: a minute. */
const QUIET_TICKS = 100;

interface Piece {
    ms: number;
    what: () => string;
}

/**
 * Writes down a tick that took too long: how long its stages took, and the longest single piece of work an actor did in
 * it, by name. The stall watch only acts on a world that has stood still for a minute; this tells of the seconds before.
 *
 * A stage's time is the clock's, so it is the whole of what ran then. A piece is timed only where an actor plans its way
 * or acts, which is where one actor alone can hold up all the others.
 */
export class SlowTicks {
    private stages: [string, number][] = [];
    private startedAt = 0;
    private longest: Piece | null = null;
    private quietUntil = 0;
    private unwritten = 0;

    public constructor(
        private readonly write: (line: string) => void = line => logger.warn(line),
        private readonly now: () => number = () => performance.now(),
    ) {}

    public start(tick: number): void {
        if (this.longest && this.longest.ms >= SLOW_TICK_MS) {
            // A click is played between ticks, and holds everyone up just the same
            this.write(`Before tick ${tick}, one piece of work took ${Math.round(this.longest.ms)} ms: ${this.longest.what()}.`);
        }
        this.startedAt = this.now();
        this.stages = [];
        this.longest = null;
    }

    /** From here on, until the next, the tick is at this stage. */
    public stage(name: string): void {
        this.stages.push([name, this.now()]);
    }

    /** Does a piece of an actor's work, and remembers the longest. `doing` is only asked for if it is written down. */
    public time<T>(actor: Actor, doing: () => string, work: () => T): T {
        const from = this.now();
        try {
            return work();
        } finally {
            const ms = this.now() - from;
            if (ms > (this.longest?.ms ?? 0)) {
                const { x, y, level } = actor.position;
                const who = isPlayer(actor) ? `player ${actor.username}` : `NPC ${(actor as Npc).key}`;
                const done = ms >= SLOW_TICK_MS / 10 ? doing() : '';
                this.longest = { ms, what: () => `${who} at ${x},${y},${level}${done && `, ${done}`}` };
            }
        }
    }

    public end(tick: number): void {
        const endedAt = this.now();
        const took = endedAt - this.startedAt;
        const { longest: piece } = this;
        this.longest = null;
        if (took < SLOW_TICK_MS) {
            return;
        }
        if (tick < this.quietUntil) {
            this.unwritten++;
            return;
        }
        const stages = this.stages.map(([name, from], index) => `${name} ${Math.round((this.stages[index + 1]?.[1] ?? endedAt) - from)}`);
        const longest = piece ? ` The longest piece: ${Math.round(piece.ms)} ms, ${piece.what()}.` : '';
        const more = this.unwritten ? ` ${this.unwritten} more slow ticks were not written down since the last line.` : '';
        this.write(`Tick ${tick} took ${Math.round(took)} ms: ${stages.join(', ')}.${longest}${more}`);
        this.quietUntil = tick + QUIET_TICKS;
        this.unwritten = 0;
    }
}

/** The world's own; an actor's turn reports to it too. */
export const slowTicks = new SlowTicks();
