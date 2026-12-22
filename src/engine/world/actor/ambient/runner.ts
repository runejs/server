import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { type Direction, directionData, directionFromIndex } from '@engine/world/direction';
import type { Position } from '@engine/world/position';
import { logger } from '@runejs/common';
import { type ConditionContext, Cooldowns, type Weighted, pick } from './behaviour';
import { Conversation, type DialogueGraph, Interrupted, type Party } from './conversation';

/**
 * Where a character looks during a beat, relative to the way its post faces, or at someone.
 */
export type Look = 'front' | 'left' | 'right' | 'back' | 'player' | 'partner';

/**
 * One thing a character does on its own: a line, an emote, a look, and how long it holds.
 */
export interface SoloBeat {
    say?: string;
    animation?: number;
    face?: Look;
    hold?: number;
}

/**
 * The kinds of state a character can be in. Each is a script on the character's own tick queue.
 */
export type StateDefinition =
    | { kind: 'post'; wait: [number, number] }
    | { kind: 'fidget'; beats: Weighted<SoloBeat[]>[] }
    | { kind: 'patrol'; points: { x: number; y: number }[]; pause: [number, number] }
    | {
          kind: 'notice';
          within: number;
          lines: string[];
          chance: number;
          hold: number;
          again: number;
          /**
           * Lines for a player the character has noticed at least `after` times before; the highest that applies
           * wins. The more a player hangs about, the more the character has to say about it.
           */
          familiar?: { after: number; lines: string[] }[];
      }
    | { kind: 'hail'; within: number; who?: string[]; topics: Weighted<string>[] }
    | { kind: 'salute'; within: number; who: string[]; beat: SoloBeat };

export type State = StateDefinition & {
    edges: Weighted<string>[];
    /**
     * Sets this mark when the state ends, for `notSince` conditions.
     */
    mark?: string;
};

/**
 * Everything a writer gives a character: its states, the conversations it can have, what it says when cut off,
 * and how fast its mood settles.
 */
export interface CharacterSheet {
    start: string;
    states: Record<string, State>;
    topics: Record<string, DialogueGraph>;
    breakOff: string[];
    /**
     * What the character does when a player nearby plays an emote, by animation id. An empty sequence is a way
     * of doing nothing, weighted against the rest.
     */
    reactions?: Record<number, Weighted<SoloBeat[]>[]>;
    /**
     * How much of the distance to neutral a mood recovers after each state.
     */
    moodDrift: number;
}

/**
 * What the runner asks of the world, replaceable for tests and for a world clock.
 */
export interface AmbientProviders {
    hour?: () => number | null;
    playersNear?: (npc: Npc, tiles: number) => Player[];
    npcsNear?: (npc: Npc, tiles: number) => Npc[];
    /**
     * A number in [0, 1) for every choice the character makes. A character given a stream of its own does not
     * shift the rolls of everything else in the world. Defaults to the game's source.
     */
    random?: () => number;
}

const LEFT_OF: Record<Direction, Direction> = {
    NORTH: 'WEST',
    WEST: 'SOUTH',
    SOUTH: 'EAST',
    EAST: 'NORTH',
    NORTHEAST: 'NORTHWEST',
    NORTHWEST: 'SOUTHWEST',
    SOUTHWEST: 'SOUTHEAST',
    SOUTHEAST: 'NORTHEAST',
};
const RIGHT_OF = Object.fromEntries(Object.entries(LEFT_OF).map(([from, to]) => [to, from])) as Record<Direction, Direction>;
const BACK_OF = Object.fromEntries(Object.entries(LEFT_OF).map(([from, to]) => [from, LEFT_OF[to]])) as Record<Direction, Direction>;

/**
 * How long a character will spend getting to a patrol point or a partner before giving up on it.
 */
const WALK_PATIENCE_TICKS = 20;

/**
 * How long a character ignores a player's further emotes after answering one.
 */
const REACT_AGAIN_TICKS = 50;

/**
 * How near a player has to be for a character to answer their emote.
 */
const REACT_TILES = 3;

const runners = new WeakMap<Npc, AmbientRunner>();

/**
 * The runner driving an NPC, if it is a background character.
 */
export const ambientOf = (npc: Npc): AmbientRunner | undefined => runners.get(npc);

/**
 * Drives one NPC through its character sheet for as long as it is in the world.
 */
export class AmbientRunner {
    public state: string;
    public mood = 0;
    private conversation: Conversation | null = null;
    private held: { finished: Promise<void>; release: () => void } | null = null;
    private paused: { resumed: Promise<void>; resume: () => void } | null = null;
    private waiting: { reject: (error: Interrupted) => void } | null = null;
    private readonly cooldowns = new Cooldowns();
    private readonly marks = new Map<string, number>();
    // Weakly: the character outlives the visits of every player it notices
    private readonly noticed = new WeakMap<Player, number>();
    private readonly noticedTimes = new WeakMap<Player, number>();
    private readonly reactedAt = new WeakMap<Player, number>();
    private reaction: { beats: SoloBeat[]; player: Player } | null = null;
    private readonly front: Direction;
    private readonly roll: () => number;

    constructor(
        public readonly npc: Npc,
        private readonly sheet: CharacterSheet,
        private readonly providers: AmbientProviders = {},
    ) {
        this.state = sheet.start;
        this.roll = providers.random ?? random;
        this.front = (Object.keys(directionData) as Direction[]).find(key => directionData[key].index === npc.faceDirection) ?? 'SOUTH';
        runners.set(npc, this);
    }

    /**
     * Starts the character. It stops wandering at random, since its sheet says where it goes.
     */
    public start(): void {
        this.npc.haltRandomMovement();
        this.loop().catch(error => logger.error(`Ambient character ${this.npc.key} stopped`, error));
    }

    public get now(): number {
        return this.npc.tickQueue.currentTick;
    }

    /**
     * Free to be hailed: at its post or fidgeting, in no conversation, not held by a player.
     */
    public get available(): boolean {
        const kind = this.sheet.states[this.state]?.kind;
        return (kind === 'post' || kind === 'fidget') && !this.conversation && !this.held && !this.paused;
    }

    public get talking(): boolean {
        return this.conversation !== null || this.held !== null;
    }

    /**
     * Cuts short whatever the character is doing. The loop picks up at its post.
     */
    public interrupt(reason: string): void {
        this.conversation?.interrupt(reason);
        this.interruptWait(reason);
    }

    private interruptWait(reason: string): void {
        const waiting = this.waiting;
        this.waiting = null;
        waiting?.reject(new Interrupted(reason));
    }

    /**
     * Holds the character still for a player, until `resume`.
     */
    public pause(): void {
        if (!this.paused) {
            let resume: () => void = () => undefined;
            const resumed = new Promise<void>(resolve => {
                resume = resolve;
            });
            this.paused = { resumed, resume };
        }
        this.interrupt('player');
    }

    public resume(): void {
        const paused = this.paused;
        this.paused = null;
        paused?.resume();
    }

    public mark(name: string): void {
        this.marks.set(name, this.now);
    }

    /**
     * An integer between `min` and `max`, both inclusive, from the character's own stream.
     */
    private between(min: number, max: number): number {
        return Math.floor(this.roll() * (max - min + 1) + min);
    }

    public nudgeMood(by: number): void {
        this.mood = Math.max(-1, Math.min(1, this.mood + by));
    }

    /**
     * A wait on the character's own queue that ends early when the character is interrupted.
     */
    public wait(ticks: number): Promise<void> {
        return new Promise<void>((resolve, reject) => {
            const waiting = { reject };
            this.waiting = waiting;
            this.npc.tickQueue.requestTicks({ ticks }).then(
                () => {
                    if (this.waiting === waiting) {
                        this.waiting = null;
                        resolve();
                    }
                },
                reason => {
                    if (this.waiting === waiting) {
                        this.waiting = null;
                    }
                    reject(new Interrupted(String(reason)));
                },
            );
        });
    }

    public get context(): ConditionContext {
        return {
            playersWithin: tiles => this.playersNear(tiles).length,
            partnerWithin: (tiles, who) => this.partnerNear(tiles, who) !== null,
            mood: this.mood,
            ticksSince: mark => {
                const at = this.marks.get(mark);
                return at === undefined ? Number.POSITIVE_INFINITY : this.now - at;
            },
            hour: this.providers.hour?.() ?? null,
            said: tag => this.conversation?.said(tag) ?? false,
        };
    }

    /**
     * Takes part in a conversation another character started, until it releases this one.
     */
    public join(conversation: Conversation): void {
        let release: () => void = () => undefined;
        const finished = new Promise<void>(resolve => {
            release = resolve;
        });
        this.held = { finished, release };
        // Only this character's own wait ends; the conversation it is joining goes on
        this.interruptWait('conversation');
        this.conversation = conversation;
    }

    public leave(): void {
        const held = this.held;
        this.held = null;
        this.conversation = null;
        held?.release();
    }

    public get party(): Party {
        return {
            npc: this.npc,
            wait: ticks => this.wait(ticks),
            face: target =>
                target === 'away' ? this.look('back') : target === 'player' ? this.look('player') : this.npc.face(target, false),
            nudgeMood: by => this.nudgeMood(by),
            mark: name => this.mark(name),
        };
    }

    /**
     * A player nearby played an emote. A character with nothing better to do answers it as its sheet says, once
     * per player for a while.
     */
    public react(animationId: number, player: Player): void {
        const ways = this.sheet.reactions?.[animationId];
        if (!ways || !this.available || this.reaction) {
            return;
        }
        const last = this.reactedAt.get(player);
        if (last !== undefined && this.now - last < REACT_AGAIN_TICKS) {
            return;
        }
        this.reactedAt.set(player, this.now);

        const chosen = pick(ways, this.context, this.cooldowns, this.now, this.roll);
        if (!chosen || chosen.to.length === 0) {
            return;
        }
        this.reaction = { beats: chosen.to, player };
        this.interruptWait('reaction');
    }

    private async loop(): Promise<void> {
        while (this.npc.exists) {
            if (this.paused) {
                await this.paused.resumed;
                continue;
            }
            if (this.held) {
                await this.held.finished;
                this.look('front');
                continue;
            }

            const state = this.sheet.states[this.state];
            if (!state) {
                logger.warn(`Ambient character ${this.npc.key} has no state '${this.state}'`);
                this.state = this.sheet.start;
                continue;
            }

            try {
                await this.execute(state);
            } catch (error) {
                if (!(error instanceof Interrupted)) {
                    throw error;
                }
            }

            const reaction = this.reaction;
            if (reaction) {
                this.reaction = null;
                this.npc.face(reaction.player, false);
                try {
                    await this.perform(reaction.beats);
                } catch (error) {
                    if (!(error instanceof Interrupted)) {
                        throw error;
                    }
                }
                this.look('front');
            }

            if (state.mark) {
                this.mark(state.mark);
            }
            this.mood -= this.mood * this.sheet.moodDrift;

            if (!this.npc.exists) {
                return;
            }
            if (this.paused || this.held) {
                this.state = this.sheet.start;
                continue;
            }

            this.state = pick(state.edges, this.context, this.cooldowns, this.now, this.roll)?.to ?? this.sheet.start;
        }
    }

    private async execute(state: State): Promise<void> {
        switch (state.kind) {
            case 'post':
                this.look('front');
                await this.wait(this.between(state.wait[0], state.wait[1]));
                return;
            case 'fidget': {
                const sequence = pick(state.beats, this.context, this.cooldowns, this.now, this.roll);
                if (sequence) {
                    await this.perform(sequence.to);
                }
                return;
            }
            case 'patrol':
                await this.patrol(state.points, state.pause);
                return;
            case 'notice':
                await this.notice(state);
                return;
            case 'hail':
                await this.hail(state);
                return;
            case 'salute': {
                const partner = this.partnerNear(state.within, state.who);
                if (partner) {
                    this.npc.face(partner, false);
                    await this.perform([state.beat]);
                }
                return;
            }
        }
    }

    private async perform(beats: SoloBeat[]): Promise<void> {
        for (const beat of beats) {
            if (beat.face) {
                this.look(beat.face);
            }
            if (beat.say !== undefined) {
                this.npc.say(beat.say);
            }
            if (beat.animation !== undefined) {
                this.npc.playAnimation(beat.animation);
            }
            await this.wait(beat.hold ?? 2);
        }
    }

    private async patrol(points: { x: number; y: number }[], pause: [number, number]): Promise<void> {
        const home = this.npc.initialPosition;
        for (const point of points) {
            const target = home.copy();
            target.x += point.x;
            target.y += point.y;
            if (await this.walkTo(target)) {
                await this.wait(this.between(pause[0], pause[1]));
            }
        }
        await this.walkTo(home.copy());
        this.look('front');
    }

    private async walkTo(target: Position): Promise<boolean> {
        this.npc.walkTo(target);
        for (let tick = 0; tick < WALK_PATIENCE_TICKS; tick++) {
            if (this.npc.position.equals(target)) {
                return true;
            }
            await this.wait(1);
        }
        return this.npc.position.equals(target);
    }

    private async notice(state: Extract<StateDefinition, { kind: 'notice' }>): Promise<void> {
        const player = this.playersNear(state.within).find(candidate => {
            const last = this.noticed.get(candidate);
            return last === undefined || this.now - last >= state.again;
        });
        if (!player) {
            return;
        }

        const times = this.noticedTimes.get(player) ?? 0;
        this.noticed.set(player, this.now);
        this.noticedTimes.set(player, times + 1);
        this.npc.face(player, false);

        const tier = [...(state.familiar ?? [])].sort((a, b) => b.after - a.after).find(candidate => times >= candidate.after);
        const lines = tier?.lines ?? state.lines;
        if (lines.length > 0 && this.roll() < state.chance) {
            this.npc.say(lines[this.between(0, lines.length - 1)]);
        }
        await this.wait(state.hold);
    }

    private async hail(state: Extract<StateDefinition, { kind: 'hail' }>): Promise<void> {
        const partner = this.partnerNear(state.within, state.who);
        const partnerRunner = partner ? ambientOf(partner) : undefined;
        if (!partner || !partnerRunner) {
            return;
        }

        const topic = pick(state.topics, this.context, this.cooldowns, this.now, this.roll);
        const graph = topic ? this.sheet.topics[topic.to] : undefined;
        if (!graph) {
            return;
        }

        if (!(await this.approach(partner))) {
            return;
        }
        if (!partnerRunner.available) {
            return;
        }

        const conversation = new Conversation(this.party, partnerRunner.party, graph, (ways, said) =>
            pick(ways, { ...this.context, said }, this.cooldowns, this.now, this.roll),
        );
        this.conversation = conversation;
        partnerRunner.join(conversation);
        try {
            await conversation.run(speaker => this.breakOffLine(speaker));
        } finally {
            this.conversation = null;
            partnerRunner.leave();
            this.look('front');
        }
    }

    /**
     * Walks up to a partner through the interaction slot, which routes and re-routes to a moving target.
     */
    private approach(partner: Npc): Promise<boolean> {
        return new Promise<boolean>(resolve => {
            let settled = false;
            const settle = (arrived: boolean): void => {
                if (!settled) {
                    settled = true;
                    resolve(arrived);
                }
            };
            this.npc.interact({ target: { kind: 'actor', actor: partner }, arriveDelay: false, run: () => settle(true) });
            (async () => {
                for (let tick = 0; tick < WALK_PATIENCE_TICKS && !settled; tick++) {
                    await this.wait(1);
                    if (!this.npc.interaction.active) {
                        break;
                    }
                }
                settle(false);
            })().catch(() => settle(false));
        });
    }

    private breakOffLine(speaker: Party): string | undefined {
        const runner = ambientOf(speaker.npc);
        const lines = runner ? runner.sheet.breakOff : this.sheet.breakOff;
        return lines.length > 0 ? lines[this.between(0, lines.length - 1)] : undefined;
    }

    private look(where: Look): void {
        if (where === 'player') {
            const player = this.playersNear(8)[0];
            if (player) {
                this.npc.face(player, false);
            }
            return;
        }
        if (where === 'partner') {
            return;
        }

        const direction =
            where === 'front'
                ? this.front
                : where === 'left'
                  ? LEFT_OF[this.front]
                  : where === 'right'
                    ? RIGHT_OF[this.front]
                    : BACK_OF[this.front];
        const delta = directionData[direction];
        const tile = this.npc.position.copy();
        tile.x += delta.deltaX * 2;
        tile.y += delta.deltaY * 2;
        this.npc.face(tile, false);
    }

    /**
     * Within `tiles` of the character in either direction. The world's searches take a box of that side length,
     * so they are asked for one wide enough and the answer is trimmed to the distance meant.
     */
    private within(tiles: number, position: Position): boolean {
        return Math.max(Math.abs(position.x - this.npc.position.x), Math.abs(position.y - this.npc.position.y)) <= tiles;
    }

    private playersNear(tiles: number): Player[] {
        const near = this.providers.playersNear
            ? this.providers.playersNear(this.npc, tiles)
            : activeWorld.findNearbyPlayers(this.npc.position, tiles * 2 + 1, this.npc.instance.instanceId);
        return near.filter(player => this.within(tiles, player.position));
    }

    private partnerNear(tiles: number, who?: string[]): Npc | null {
        const near = this.providers.npcsNear
            ? this.providers.npcsNear(this.npc, tiles)
            : activeWorld.findNearbyNpcs(this.npc.position, tiles * 2 + 1, this.npc.instance.instanceId);
        return (
            near.find(other => {
                if (other === this.npc || (who && !who.includes(other.key)) || !this.within(tiles, other.position)) {
                    return false;
                }
                const runner = ambientOf(other);
                return runner !== undefined && runner.available;
            }) ?? null
        );
    }
}

/**
 * Makes an NPC a background character with the given sheet.
 */
export const startAmbient = (npc: Npc, sheet: CharacterSheet, providers?: AmbientProviders): AmbientRunner => {
    const runner = new AmbientRunner(npc, sheet, providers);
    runner.start();
    return runner;
};

/**
 * Lets every background character near a player answer the emote the player just played.
 */
export const reactNearby = (player: Player, animationId: number): void => {
    const near = activeWorld.findNearbyNpcs(player.position, REACT_TILES * 2 + 1, player.instance.instanceId);
    for (const npc of near) {
        const runner = ambientOf(npc);
        const close = Math.max(Math.abs(npc.position.x - player.position.x), Math.abs(npc.position.y - player.position.y)) <= REACT_TILES;
        if (runner && close) {
            runner.react(animationId, player);
        }
    }
};
