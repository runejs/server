import type { Npc } from '@engine/world/actor/npc';
import { logger } from '@runejs/common';
import type { Weighted } from './behaviour';

/**
 * Where a speaker looks during a beat, if not at the partner.
 */
export type Facing = 'partner' | 'away' | 'player';

/**
 * One turn of a conversation: a line, an emote, a look, and how long it hangs before the next.
 */
export interface Beat {
    speaker: 'a' | 'b';
    say?: string;
    animation?: number;
    face?: Facing;
    /**
     * Ticks before the next beat. Defaults to the conversation's pace.
     */
    hold?: number;
    /**
     * Names this beat so later options can refer back to it with `said` and `notSaid`.
     */
    tags?: string[];
    /**
     * How the beat moves each side's mood.
     */
    mood?: { a?: number; b?: number };
    /**
     * Marks set on both sides when the beat is spoken; a story's next chapter is gated on the last one's mark.
     */
    mark?: string | string[];
    /**
     * Ways onward. None: the conversation ends here.
     */
    next: Weighted<string>[];
}

export interface DialogueGraph {
    start: string;
    beats: Record<string, Beat>;
    /**
     * Default ticks between beats. Five reads comfortably.
     */
    pace?: number;
}

/**
 * What a conversation needs from each side: an actor and the runner that holds it.
 */
export interface Party {
    npc: Npc;
    /**
     * Waits on the party's own queue; rejects if the party is interrupted or gone.
     */
    wait(ticks: number): Promise<void>;
    face(target: Npc | 'away' | 'player'): void;
    nudgeMood(by: number): void;
    mark(name: string): void;
}

export class Interrupted extends Error {
    constructor(public readonly reason: string) {
        super(`Interrupted: ${reason}`);
    }
}

/**
 * Walks every beat and every way of a graph, so a writer's mistake is found by a test rather than by a player.
 *
 * @returns The problems found, empty when the graph is sound.
 */
export const checkGraph = (name: string, graph: DialogueGraph, lineLimit = 70): string[] => {
    const problems: string[] = [];
    if (!graph.beats[graph.start]) {
        problems.push(`${name}: start beat '${graph.start}' does not exist`);
    }
    for (const [id, beat] of Object.entries(graph.beats)) {
        if (beat.say !== undefined && beat.say.length > lineLimit) {
            problems.push(`${name}/${id}: line is ${beat.say.length} characters, over ${lineLimit}`);
        }
        if (beat.say === undefined && beat.animation === undefined && beat.face === undefined) {
            problems.push(`${name}/${id}: beat says, shows and looks at nothing`);
        }
        for (const way of beat.next) {
            if (!graph.beats[way.to]) {
                problems.push(`${name}/${id}: leads to '${way.to}', which does not exist`);
            }
        }
    }

    // every beat reachable from the start must be able to reach a leaf
    const reachesLeaf = new Set<string>();
    let grew = true;
    while (grew) {
        grew = false;
        for (const [id, beat] of Object.entries(graph.beats)) {
            if (reachesLeaf.has(id)) {
                continue;
            }
            if (beat.next.length === 0 || beat.next.some(way => reachesLeaf.has(way.to))) {
                reachesLeaf.add(id);
                grew = true;
            }
        }
    }
    for (const id of Object.keys(graph.beats)) {
        if (!reachesLeaf.has(id)) {
            problems.push(`${name}/${id}: no way from here ever ends the conversation`);
        }
    }
    return problems;
};

/**
 * Two characters trading the beats of a graph. Runs on the first party's queue; the second is held for the
 * duration. Ends at a leaf, when either side is interrupted, or when either is gone.
 */
export class Conversation {
    private readonly spoken = new Set<string>();
    private interruption: string | null = null;

    constructor(
        private readonly a: Party,
        private readonly b: Party,
        private readonly graph: DialogueGraph,
        private readonly choose: (ways: Weighted<string>[], said: (tag: string) => boolean) => Weighted<string> | null,
    ) {}

    public said(tag: string): boolean {
        return this.spoken.has(tag);
    }

    /**
     * Ends the conversation at the current beat. The side that was speaking says the break-off line, if any.
     */
    public interrupt(reason: string): void {
        this.interruption = reason;
    }

    public async run(breakOff?: (speaker: Party) => string | undefined): Promise<void> {
        const pace = this.graph.pace ?? 5;
        this.a.face(this.b.npc);
        this.b.face(this.a.npc);

        let current: string | null = this.graph.start;
        let speaker: Party = this.a;
        try {
            while (current) {
                const beat: Beat | undefined = this.graph.beats[current];
                if (!beat) {
                    logger.warn(`Conversation beat '${current}' does not exist`);
                    return;
                }
                speaker = beat.speaker === 'a' ? this.a : this.b;
                const listener = beat.speaker === 'a' ? this.b : this.a;

                if (!speaker.npc.exists || !listener.npc.exists) {
                    return;
                }

                this.perform(beat, speaker, listener);
                for (const tag of beat.tags ?? []) {
                    this.spoken.add(tag);
                }

                if (beat.next.length === 0) {
                    await this.a.wait(beat.hold ?? pace);
                    return;
                }

                await this.a.wait(beat.hold ?? pace);
                if (this.interruption) {
                    throw new Interrupted(this.interruption);
                }

                current = this.choose(beat.next, tag => this.said(tag))?.to ?? null;
            }
        } catch (error) {
            if (error instanceof Interrupted && speaker.npc.exists) {
                const line = breakOff?.(speaker);
                if (line) {
                    speaker.npc.say(line);
                }
                return;
            }
            if (!(error instanceof Interrupted)) {
                throw error;
            }
        }
    }

    private perform(beat: Beat, speaker: Party, listener: Party): void {
        if (beat.face === 'away') {
            speaker.face('away');
        } else if (beat.face === 'player') {
            speaker.face('player');
        } else {
            speaker.face(listener.npc);
        }
        if (beat.say !== undefined) {
            speaker.npc.say(beat.say);
        }
        if (beat.animation !== undefined) {
            speaker.npc.playAnimation(beat.animation);
        }
        if (beat.mood?.a) {
            this.a.nudgeMood(beat.mood.a);
        }
        if (beat.mood?.b) {
            this.b.nudgeMood(beat.mood.b);
        }
        for (const mark of beat.mark === undefined ? [] : Array.isArray(beat.mark) ? beat.mark : [beat.mark]) {
            this.a.mark(mark);
            this.b.mark(mark);
        }
    }
}
