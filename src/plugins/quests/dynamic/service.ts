import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { z } from 'zod';
import type { Frontier } from './play';
import type { LoadedQuest } from './registry';
import { Area, Beat, type Condition, Home, OwnSagaItem, QuestCutscene, type World } from './schema';
import type { DynamicQuestState } from './state';
import { DynamicQuest } from './store';
import { type Finding, type QuestCatalog, validateQuest, validateWorld } from './validate';

/**
 * The quest service: the frontiers players have reached, the beats game masters stage for them, and the keeper's
 * merges into canon. See docs/DYNAMIC-QUESTS.md#the-quest-service.
 *
 * Canon is the quest directory under `data/quests/dynamic`. Staged beats live under the staging root, one folder
 * per quest and player: a staged beat plays for the player it was written for at once, and for everyone else once
 * the keeper merges it. The frontier queue is kept in the staging root too, so a restart loses nothing.
 */

export type FrontierPriority = 'waiting' | 'prefetch';
/**
 * `ruling`: another player's game master has already staged a beat that answers this frontier; it waits for the
 * keeper to merge that beat (and so answer it) or reject it (and so queue it for this player's own game master).
 */
export type FrontierStatus = 'queued' | 'claimed' | 'staged' | 'deferred' | 'ruling';

export interface FrontierRecord {
    id: string;
    quest: string;
    player: string;
    frontier: Frontier;
    /** The player's quest state when they reached it: what the beat written for it has to fit. */
    state: DynamicQuestState;
    priority: FrontierPriority;
    status: FrontierStatus;
    createdAt: number;
    claimedAt?: number;
    /** When a game master last gave it back. */
    deferredAt?: number;
    /** How many times it has been given back since anything relevant changed: how long the next wait is. */
    deferrals?: number;
    /** What the game master who gave it back said to wait for, over the backed-off wait. */
    until?: DeferUntil;
    beat?: string;
    /** For a ruling: the player whose staged beat answers it. */
    stagedBy?: string;
    reason?: string;
}

export interface StagedFile {
    beat: Beat;
    frontier: string;
    player: string;
    stagedAt: number;
    status: 'staged' | 'rejected';
    reason?: string;
}

/** A cutscene a game master staged for one player, as kept in the staging folder. */
export interface StagedCutsceneFile {
    cutscene: QuestCutscene;
    player: string;
    stagedAt: number;
    status: 'staged' | 'rejected';
    reason?: string;
}

export interface CutsceneResult {
    done: boolean;
    cutscene?: string;
    errors: Finding[];
}

export interface StageResult {
    staged: boolean;
    beat?: string;
    errors: Finding[];
}

export interface QuestServiceHooks {
    /** The conditions as they hold for an online player right now; null when the player is offline. */
    conditionsFor?(player: string, quest: DynamicQuest): ((condition: Condition) => boolean) | null;
    /** A beat was staged for a frontier the player was waiting at. */
    answered?(record: FrontierRecord, beat: Beat): void;
    /**
     * What can play changed: a beat staged, rejected, merged, superseded or planted, an item or a world changed, or a
     * reload. The plugin refreshes its hooks: the items staged beats bring, the items and objects they listen for.
     */
    playChanged?(): void;
    now?(): number;
}

/** A claim not answered within this long goes back to the queue. */
export const CLAIM_TIMEOUT_MS = 10 * 60 * 1000;
/**
 * How long a frontier given back waits before it is queued again, by how many times it has been given back: whatever
 * kept it from being answered may have changed, and the player still waits. Every wake is a game master's turn, so a
 * frontier given back again waits longer, up to a day; anything relevant changing queues it at once instead.
 */
export const DEFER_BACKOFF_MS = [30 * 60 * 1000, 2 * 60 * 60 * 1000, 8 * 60 * 60 * 1000, 24 * 60 * 60 * 1000];

/** The wait after the n-th time a frontier is given back (1 is the first). */
export const deferWait = (deferrals: number): number => DEFER_BACKOFF_MS[Math.min(Math.max(deferrals, 1), DEFER_BACKOFF_MS.length) - 1];

/**
 * What a game master giving a frontier back says to wait for, in place of the backed-off wait: the player reaching
 * an act, or a time.
 */
export interface DeferUntil {
    act?: number;
    /** Milliseconds since the epoch. */
    at?: number;
}

/**
 * Reads a game master's "until": `{ act }` or `{ at }`, "after act 2" or "act 2", or a time (an ISO date or epoch
 * milliseconds). Throws on anything else, so a hint is never silently ignored.
 */
export const parseDeferUntil = (input: unknown): DeferUntil | undefined => {
    if (input === undefined || input === null || input === '') {
        return undefined;
    }
    if (typeof input === 'number' && Number.isFinite(input)) {
        return { at: input };
    }
    if (typeof input === 'object') {
        const { act, at } = input as { act?: unknown; at?: unknown };
        const until: DeferUntil = {};
        if (act !== undefined) {
            if (!Number.isInteger(act) || (act as number) < 1) {
                throw new Error('until.act is an act number, 1 or more');
            }
            until.act = act as number;
        }
        if (at !== undefined) {
            const time = typeof at === 'number' ? at : Date.parse(String(at));
            if (!Number.isFinite(time)) {
                throw new Error('until.at is a time: an ISO date or epoch milliseconds');
            }
            until.at = time;
        }
        if (until.act === undefined && until.at === undefined) {
            throw new Error('until names an act or a time: { "act": 2 } or { "at": "2026-12-19T12:00:00Z" }');
        }
        return until;
    }
    const text = String(input).trim();
    const act = /^(?:after\s+)?act\s+(\d+)$/i.exec(text);
    if (act) {
        return parseDeferUntil({ act: Number(act[1]) });
    }
    const time = Date.parse(text);
    if (Number.isFinite(time)) {
        return { at: time };
    }
    throw new Error(`until "${text}" is neither "after act N" nor a time`);
};

export class QuestService {
    private readonly canon = new Map<string, LoadedQuest>();
    private readonly frontiers = new Map<string, FrontierRecord>();
    private readonly perPlayer = new Map<string, DynamicQuest>();

    public constructor(
        quests: LoadedQuest[],
        private readonly stagingRoot: string,
        private readonly catalog: QuestCatalog,
        private readonly hooks: QuestServiceHooks = {},
    ) {
        for (const loaded of quests) {
            this.canon.set(loaded.quest.id, loaded);
        }
        for (const record of this.readQueue()) {
            this.frontiers.set(record.id, record);
        }
    }

    public quests(): DynamicQuest[] {
        return [...this.canon.values()].map(loaded => loaded.quest);
    }

    /** The quest as one player plays it: canon, plus the beats staged for them that the keeper has not rejected. */
    public questFor(player: string, questId: string): DynamicQuest {
        const loaded = this.requireQuest(questId);
        const key = `${player}|${questId}`;
        const cached = this.perPlayer.get(key);
        if (cached) {
            return cached;
        }

        const files = this.stagedFiles(questId, player);
        const quest = new DynamicQuest(
            loaded.quest.saga,
            [...loaded.quest.list, ...files.filter(file => file.status === 'staged').map(file => file.beat)],
            files.filter(file => file.status === 'rejected').map(file => file.beat),
            [...loaded.quest.cutscenes, ...this.stagedCutscenes(questId, player)],
        );
        this.perPlayer.set(key, quest);
        return quest;
    }

    /**
     * Records a frontier a player reached. The same frontier reached twice by one player is one record; reaching
     * it while waiting raises a prefetch to the front of the queue.
     */
    public reached(player: string, frontier: Frontier, state: DynamicQuestState, priority: FrontierPriority): FrontierRecord {
        const id = frontierId(player, frontier);
        const existing = this.frontiers.get(id);
        if (existing) {
            if (priority === 'waiting' && existing.priority === 'prefetch') {
                existing.priority = 'waiting';
                this.writeQueue();
            }
            return existing;
        }

        const record: FrontierRecord = {
            id,
            quest: frontier.quest,
            player,
            frontier,
            state: structuredClone(state),
            priority,
            status: 'queued',
            createdAt: this.now(),
        };
        const pending = this.pendingAnswer(record);
        if (pending) {
            record.status = 'ruling';
            record.beat = pending.beat.id;
            record.stagedBy = pending.player;
        }
        this.frontiers.set(id, record);
        this.writeQueue();
        return record;
    }

    public frontier(id: string): FrontierRecord | undefined {
        this.reopenDue();
        return this.frontiers.get(id);
    }

    /**
     * Frontier records, of quests in canon; with `parked`, those of quests that are not (dropped at a reload, their
     * folder gone or failing validation), kept for when the quest loads again but out of every queue meanwhile.
     */
    public list(filter: { player?: string; status?: FrontierStatus; parked?: boolean } = {}): FrontierRecord[] {
        this.reopenDue();
        return [...this.frontiers.values()].filter(
            record =>
                this.isParked(record) === Boolean(filter.parked) &&
                (!filter.player || record.player === filter.player) &&
                (!filter.status || record.status === filter.status),
        );
    }

    /** Whether a frontier's quest is out of canon: nothing can answer it until the quest loads again. */
    public isParked(record: FrontierRecord): boolean {
        return !this.canon.has(record.quest);
    }

    private parkedProblem(record: FrontierRecord): string | null {
        return this.isParked(record)
            ? `quest ${record.quest} is not loaded (dropped at a reload); its frontier waits for it to load again`
            : null;
    }

    /**
     * Claims the most urgent open frontier, for one player or any: a player waiting before a prefetch, then the
     * oldest. A claim that was never answered is reclaimable after `CLAIM_TIMEOUT_MS`.
     */
    public next(player?: string): FrontierRecord | null {
        const now = this.now();
        const open = this.list({ player, status: 'queued' });
        open.sort((a, b) => Number(b.priority === 'waiting') - Number(a.priority === 'waiting') || a.createdAt - b.createdAt);

        const record = open[0];
        if (!record) {
            return null;
        }

        record.status = 'claimed';
        record.claimedAt = now;
        this.writeQueue();
        return record;
    }

    /**
     * Stages a beat for a frontier. The beat must answer exactly that frontier, its conditions must hold for the
     * player who reached it, and the quest with the beat added must still validate. On success the beat plays for
     * that player from their next click.
     */
    public stage(frontierId: string, input: unknown): StageResult {
        const record = this.frontiers.get(frontierId);
        if (!record) {
            return failure('frontier', `no frontier ${frontierId}`);
        }
        const parked = this.parkedProblem(record);
        if (parked) {
            return failure('frontier', parked);
        }
        if (record.status === 'staged') {
            return failure('frontier', `frontier ${frontierId} already has beat ${record.beat}`);
        }

        const parsed = Beat.safeParse(input);
        if (!parsed.success) {
            return {
                staged: false,
                errors: parsed.error.issues.map(issue => ({
                    severity: 'error' as const,
                    where: `beat.${issue.path.join('.') || '(root)'}`,
                    message: issue.message,
                })),
            };
        }

        const beat = parsed.data;
        if (beat.supersedes) {
            return failure('beat.supersedes', 'a frontier is answered with a new beat; only the keeper replaces one (dq_supersede)');
        }
        const quest = this.questFor(record.player, record.quest);
        const entryProblem = this.entryProblem(record, quest, beat);
        if (entryProblem) {
            return failure('beat.entry', entryProblem);
        }
        const spine = spineProblem(actsOf(quest, beat, record), quest, beat);
        if (spine) {
            return failure('beat.effects', spine);
        }
        if (this.beatIdTaken(record.quest, beat.id)) {
            return failure('beat.id', `${beat.id} is already used in this quest; choose another`);
        }
        const clash = this.itemClash(record.quest, record.player, beat);
        if (clash) {
            return failure('beat.items', clash);
        }

        const withBeat = new DynamicQuest(quest.saga, [...quest.list, beat], [], quest.cutscenes);
        const errors = validateQuest(withBeat, this.catalog).filter(finding => finding.severity === 'error');
        if (errors.length > 0) {
            return { staged: false, errors };
        }

        const file: StagedFile = { beat, frontier: record.id, player: record.player, stagedAt: this.now(), status: 'staged' };
        const directory = this.stagingDirectory(record.quest, record.player);
        mkdirSync(directory, { recursive: true });
        writeFileSync(join(directory, `${beat.id}.json`), `${JSON.stringify(file, null, 4)}\n`);
        this.perPlayer.delete(`${record.player}|${record.quest}`);

        record.status = 'staged';
        record.beat = beat.id;
        delete record.reason;
        this.writeQueue();
        // Before the player is hailed: the beat's items exist and what it listens for is heard from their next click
        this.hooks.playChanged?.();

        if (record.priority === 'waiting') {
            this.hooks.answered?.(record, beat);
        }
        return { staged: true, beat: beat.id, errors: [] };
    }

    /**
     * Gives a frontier back: the game master could not answer it now. The NPC keeps deflecting. It is queued again
     * after a wait that grows each time it is given back (`DEFER_BACKOFF_MS`), or at what `until` names, and at once
     * when something relevant changes (`reopenDeferred`).
     */
    public defer(frontierId: string, reason: string, until?: DeferUntil): FrontierRecord {
        const record = this.frontiers.get(frontierId);
        if (!record) {
            throw new Error(`no frontier ${frontierId}`);
        }
        const parked = this.parkedProblem(record);
        if (parked) {
            throw new Error(parked);
        }
        record.status = 'deferred';
        record.reason = reason;
        record.deferredAt = this.now();
        record.deferrals = (record.deferrals ?? 0) + 1;
        if (until) {
            record.until = until;
        } else {
            delete record.until;
        }
        this.writeQueue();
        return record;
    }

    /** When a deferred frontier is due back on its own: its `until` time, or the backed-off wait; never, for an act. */
    private deferralDue(record: FrontierRecord): number {
        if (record.until?.act !== undefined) {
            return Number.POSITIVE_INFINITY;
        }
        if (record.until?.at !== undefined) {
            return record.until.at;
        }
        return (record.deferredAt ?? record.createdAt) + deferWait(record.deferrals ?? 1);
    }

    /**
     * Puts back in the queue what has waited long enough elsewhere: a claim nobody answered within `CLAIM_TIMEOUT_MS`
     * and a deferral whose wait is over, so that `dq_next` and the director, who wake on queued frontiers, see them
     * again. A deferral keeps its reason, for the next game master to read, and its count, so that giving it back
     * again waits longer. Records from before deferrals were timed count from when they were reached.
     */
    private reopenDue(): void {
        const now = this.now();
        let reopened = false;
        for (const record of this.frontiers.values()) {
            if (this.isParked(record)) {
                // Out of every queue until its quest loads again; its times run on, so it is due then if due at all
                continue;
            }
            const claimExpired = record.status === 'claimed' && now - (record.claimedAt ?? 0) > CLAIM_TIMEOUT_MS;
            const deferralOver = record.status === 'deferred' && now > this.deferralDue(record);
            if (claimExpired) {
                record.status = 'queued';
                delete record.claimedAt;
                reopened = true;
            } else if (deferralOver) {
                this.requeueDeferred(record, null);
                reopened = true;
            }
        }
        if (reopened) {
            this.writeQueue();
        }
    }

    /**
     * Queues a deferred frontier again. One woken by a change (`because`) starts its backoff over: what it waited for
     * may have happened. One whose wait ran out keeps its count.
     */
    private requeueDeferred(record: FrontierRecord, because: string | null): void {
        const reason = (record.reason ?? 'no reason given').replace(/^deferred earlier: /, '');
        record.reason = because ? `deferred earlier: ${reason}; queued again: ${because}` : `deferred earlier: ${reason}`;
        record.status = 'queued';
        delete record.deferredAt;
        delete record.until;
        if (because) {
            delete record.deferrals;
        }
    }

    /**
     * Something a deferred frontier may have waited for happened: queues the quest's deferrals again at once (those
     * of one player, when it is their progress), but for one waiting on an act the player has not reached.
     */
    private reopenDeferred(questId: string, because: string, player?: { name: string; act: number }): void {
        let reopened = false;
        for (const record of this.frontiers.values()) {
            if (record.status !== 'deferred' || record.quest !== questId || (player && record.player !== player.name)) {
                continue;
            }
            const waitsForAct = record.until?.act;
            if (waitsForAct !== undefined && (!player || player.act < waitsForAct)) {
                continue;
            }
            this.requeueDeferred(record, because);
            reopened = true;
        }
        if (reopened) {
            this.writeQueue();
        }
    }

    /**
     * A player moved on in a quest (an act started, the quest completed: its last act counts as reached): their
     * frontiers in it that were given back are queued again, those waiting for an act once they are in it.
     */
    public progressed(player: string, questId: string, act: number): void {
        this.reopenDeferred(questId, `${player} moved on to act ${act}`, { name: player, act });
    }

    /**
     * Every staged beat awaiting the keeper: first those other players are waiting on (`wantedBy`), then the oldest.
     */
    public staged(): (StagedFile & { quest: string; wantedBy: string[] })[] {
        const wanted = (questId: string, beatId: string) =>
            this.list({ status: 'ruling' })
                .filter(record => record.quest === questId && record.beat === beatId)
                .map(record => record.player);
        return [...this.canon.keys()]
            .flatMap(questId =>
                this.stagingPlayers(questId).flatMap(player =>
                    this.stagedFiles(questId, player).map(file => ({ ...file, quest: questId, wantedBy: wanted(questId, file.beat.id) })),
                ),
            )
            .filter(file => file.status === 'staged')
            .sort((a, b) => Number(b.wantedBy.length > 0) - Number(a.wantedBy.length > 0) || a.stagedAt - b.stagedAt);
    }

    /**
     * Makes a staged beat canon: it moves into the quest's directory and plays for everyone. Fails when it no
     * longer validates against canon, for example because another player's beat for the same entry was merged first.
     */
    public merge(questId: string, player: string, beatId: string): Finding[] {
        const loaded = this.requireQuest(questId);
        const file = this.requireStaged(questId, player, beatId);
        const merged = new DynamicQuest(loaded.quest.saga, [...loaded.quest.list, file.beat], [], loaded.quest.cutscenes);
        // The act order as staging checked it, against the frontier it answered; a planted beat against its entry
        const spine = spineProblem(actsOf(merged, file.beat, this.frontiers.get(file.frontier)), merged, file.beat);
        if (spine) {
            return [error('beat.effects', spine)];
        }
        const errors = validateQuest(merged, this.catalog).filter(finding => finding.severity === 'error');
        if (errors.length > 0) {
            return errors;
        }

        const beats = join(loaded.directory, 'beats');
        mkdirSync(beats, { recursive: true });
        writeFileSync(join(beats, `grown-${beatId}.json`), `${JSON.stringify(file.beat, null, 4)}\n`);
        rmSync(join(this.stagingDirectory(questId, player), `${beatId}.json`));

        this.canon.set(questId, { ...loaded, quest: merged });
        this.forget(questId);
        this.resolveWith(questId, player, file.beat);
        this.reopenDeferred(questId, `beat ${beatId} was merged`);
        this.hooks.playChanged?.();
        return [];
    }

    /**
     * The keeper replaces a canon beat with a new version (`supersedes`, the same entry): to add an option a player
     * would want, say. It goes straight into the quest's folder; later players get it, and a conversation already
     * in the old version carries on.
     */
    public supersede(questId: string, input: unknown): Finding[] {
        const loaded = this.requireQuest(questId);
        const parsed = Beat.safeParse(input);
        if (!parsed.success) {
            return parsed.error.issues.map(issue => ({
                severity: 'error' as const,
                where: `beat.${issue.path.join('.') || '(root)'}`,
                message: issue.message,
            }));
        }
        const beat = parsed.data;
        if (!beat.supersedes || !loaded.quest.beat(beat.supersedes)) {
            return [{ severity: 'error', where: 'beat.supersedes', message: 'name the canon beat this one replaces' }];
        }
        if (this.beatIdTaken(questId, beat.id)) {
            return [{ severity: 'error', where: 'beat.id', message: `${beat.id} is already used in this quest; choose another` }];
        }

        const updated = new DynamicQuest(loaded.quest.saga, [...loaded.quest.list, beat], [], loaded.quest.cutscenes);
        const errors = validateQuest(updated, this.catalog).filter(finding => finding.severity === 'error');
        if (errors.length > 0) {
            return errors;
        }
        const beats = join(loaded.directory, 'beats');
        mkdirSync(beats, { recursive: true });
        writeFileSync(join(beats, `grown-${beat.id}.json`), `${JSON.stringify(beat, null, 4)}\n`);
        this.canon.set(questId, { ...loaded, quest: updated });
        this.forget(questId);
        this.reopenDeferred(questId, `beat ${beat.supersedes} was superseded by ${beat.id}`);
        this.hooks.playChanged?.();
        return [];
    }

    /**
     * A game master plants a story in one object near a cast member: a beat whose entry is that object, on its
     * tile, with one option. It is staged for the player the game master writes for (who finds it at once) and goes
     * to the keeper like any other staged beat. It answers no frontier: objects never make frontiers.
     */
    public plant(questId: string, player: string, input: unknown): StageResult {
        const parsed = Beat.safeParse(input);
        if (!parsed.success) {
            return {
                staged: false,
                errors: parsed.error.issues.map(issue => ({
                    severity: 'error' as const,
                    where: `beat.${issue.path.join('.') || '(root)'}`,
                    message: issue.message,
                })),
            };
        }
        const beat = parsed.data;
        if (!('on' in beat.entry) || !('object' in beat.entry.on)) {
            return failure(
                'beat.entry',
                'a planted beat enters from an object: { "on": { "object": id, "at": { x, y }, "option": "Search" } }',
            );
        }
        if (beat.supersedes) {
            return failure('beat.supersedes', 'only the keeper replaces a beat (dq_supersede)');
        }
        if (this.beatIdTaken(questId, beat.id)) {
            return failure('beat.id', `${beat.id} is already used in this quest; choose another`);
        }
        const clash = this.itemClash(questId, player, beat);
        if (clash) {
            return failure('beat.items', clash);
        }
        const quest = this.questFor(player, questId);
        const spine = spineProblem(actsOf(quest, beat), quest, beat);
        if (spine) {
            return failure('beat.effects', `${spine}; name the acts it plays in with "acts"`);
        }
        const errors = validateQuest(new DynamicQuest(quest.saga, [...quest.list, beat], [], quest.cutscenes), this.catalog).filter(
            finding => finding.severity === 'error',
        );
        if (errors.length > 0) {
            return { staged: false, errors };
        }

        const file: StagedFile = { beat, frontier: 'plant', player, stagedAt: this.now(), status: 'staged' };
        const directory = this.stagingDirectory(questId, player);
        mkdirSync(directory, { recursive: true });
        writeFileSync(join(directory, `${beat.id}.json`), `${JSON.stringify(file, null, 4)}\n`);
        this.perPlayer.delete(`${player}|${questId}`);
        this.hooks.playChanged?.();
        return { staged: true, beat: beat.id, errors: [] };
    }

    /** Where the quest listens. */
    public world(questId: string): World {
        return this.requireQuest(questId).world;
    }

    /**
     * The keeper adds an area to the quest's world, or redraws one with the same id: to follow where players go.
     * It is written to `world.json` in the quest's folder at once, like a supersede.
     */
    public setArea(questId: string, input: unknown): Finding[] {
        const loaded = this.requireQuest(questId);
        const parsed = Area.safeParse(input);
        if (!parsed.success) {
            return parsed.error.issues.map(issue => ({
                severity: 'error' as const,
                where: `area.${issue.path.join('.') || '(root)'}`,
                message: issue.message,
            }));
        }
        const area = parsed.data;
        return this.writeWorld(loaded, {
            ...loaded.world,
            areas: [...loaded.world.areas.filter(existing => existing.id !== area.id), area],
        });
    }

    private writeWorld(loaded: LoadedQuest, world: World): Finding[] {
        const errors = validateWorld(world, loaded.quest, this.catalog).filter(finding => finding.severity === 'error');
        if (errors.length > 0) {
            return errors;
        }

        writeFileSync(join(loaded.directory, 'world.json'), `${JSON.stringify(world, null, 4)}\n`);
        this.canon.set(loaded.quest.id, { ...loaded, world });
        this.hooks.playChanged?.();
        return [];
    }

    /**
     * The keeper moves a cast member to where the story says they belong, or back where the game spawned them with
     * `home: null`. Written to `world.json` at once; the plugin moves the NPC.
     */
    public setHome(questId: string, role: string, input: unknown): Finding[] {
        const loaded = this.requireQuest(questId);
        const homes = (loaded.world.homes ?? []).filter(home => home.role !== role);
        if (input !== null) {
            const parsed = Home.safeParse({ ...(input as object), role });
            if (!parsed.success) {
                return parsed.error.issues.map(issue => ({
                    severity: 'error' as const,
                    where: `home.${issue.path.join('.') || '(root)'}`,
                    message: issue.message,
                }));
            }
            homes.push(parsed.data);
        }
        return this.writeWorld(loaded, { ...loaded.world, homes });
    }

    /**
     * The keeper adds one of the quest's own items to the saga, or changes one (`id` names it): a copy of an existing
     * item with its own name, examine, colours and options. Written to `saga.json` at once; the item exists, with a
     * permanent id, as soon as this returns without errors.
     */
    public setItem(questId: string, input: unknown): Finding[] {
        const loaded = this.requireQuest(questId);
        const parsed = OwnSagaItem.safeParse(input);
        if (!parsed.success) {
            return parsed.error.issues.map(issue => ({
                severity: 'error' as const,
                where: `item.${issue.path.join('.') || '(root)'}`,
                message: issue.message,
            }));
        }
        const item = parsed.data;
        const inBeat = loaded.quest.list.some(beat => beat.items?.some(candidate => candidate.id === item.id));
        if (inBeat) {
            return [
                { severity: 'error', where: `item.id`, message: `${item.id} was brought in by a beat; change it there (dq_supersede)` },
            ];
        }
        const items = loaded.quest.saga.items.some(candidate => candidate.id === item.id)
            ? loaded.quest.saga.items.map(candidate => (candidate.id === item.id ? item : candidate))
            : [...loaded.quest.saga.items, item];
        const saga = { ...loaded.quest.saga, items };
        // The quest as it will stand, cutscenes included: beats that play one are checked against them
        const quest = new DynamicQuest(saga, [...loaded.quest.list], [], loaded.quest.cutscenes);
        const errors = validateQuest(quest, this.catalog).filter(finding => finding.severity === 'error');
        if (errors.length > 0) {
            return errors;
        }

        writeFileSync(join(loaded.directory, 'saga.json'), `${JSON.stringify(saga, null, 4)}\n`);
        this.canon.set(questId, { ...loaded, quest });
        this.forget(questId);
        this.reopenDeferred(questId, `item ${item.id} was added or changed`);
        this.hooks.playChanged?.();
        return [];
    }

    /**
     * Replaces canon with the quests as their folders now load (a hand edit, a pulled commit). A quest that no longer
     * loads, its folder gone or failing validation, leaves canon: nothing of it plays from memory once the files say
     * otherwise. Its frontiers and staged beats stay on disk for when it loads again.
     * @returns the quests reloaded, and those dropped from canon.
     */
    public reload(quests: LoadedQuest[]): { reloaded: string[]; dropped: string[] } {
        const loadedIds = new Set(quests.map(loaded => loaded.quest.id));
        const dropped = [...this.canon.keys()].filter(questId => !loadedIds.has(questId));
        const before = new Map([...this.canon].map(([questId, loaded]) => [questId, fingerprint(loaded)]));
        for (const questId of dropped) {
            this.canon.delete(questId);
            this.forget(questId);
        }
        for (const loaded of quests) {
            this.canon.set(loaded.quest.id, loaded);
            this.forget(loaded.quest.id);
            // Only a reload that changed the quest is news to what was deferred in it
            if (before.get(loaded.quest.id) !== fingerprint(loaded)) {
                this.reopenDeferred(loaded.quest.id, 'its files changed (reload)');
            }
        }
        this.hooks.playChanged?.();
        return { reloaded: [...loadedIds], dropped };
    }

    /**
     * A game master stages a cutscene for the player they write for: it plays for that player (when a beat staged for
     * them names it) until the keeper merges or rejects it. Staging a cutscene with the id of one already staged for
     * the same player replaces it; a canon cutscene's id is taken. The quest with it must still validate.
     */
    public stageCutscene(questId: string, player: string, input: unknown): CutsceneResult {
        const parsed = QuestCutscene.safeParse(input);
        if (!parsed.success) {
            return { done: false, errors: schemaFindings('cutscene', parsed.error.issues) };
        }
        const cutscene = parsed.data;
        const loaded = this.requireQuest(questId);
        if (loaded.quest.cutscenes.some(candidate => candidate.id === cutscene.id)) {
            return { done: false, errors: [error('cutscene.id', `${cutscene.id} is a canon cutscene; choose another id`)] };
        }
        const staged = this.stagedCutscenes(questId, player).filter(candidate => candidate.id !== cutscene.id);
        const quest = this.questFor(player, questId);
        const withCutscene = new DynamicQuest(quest.saga, [...quest.list], [], [...loaded.quest.cutscenes, ...staged, cutscene]);
        const errors = validateQuest(withCutscene, this.catalog).filter(finding => finding.severity === 'error');
        if (errors.length > 0) {
            return { done: false, errors };
        }

        const file: StagedCutsceneFile = { cutscene, player, stagedAt: this.now(), status: 'staged' };
        const directory = this.cutsceneStagingDirectory(questId, player);
        mkdirSync(directory, { recursive: true });
        writeFileSync(join(directory, `${cutscene.id}.json`), `${JSON.stringify(file, null, 4)}\n`);
        this.perPlayer.delete(`${player}|${questId}`);
        return { done: true, cutscene: cutscene.id, errors: [] };
    }

    /** Every cutscene staged for some player and not yet ruled on, oldest first. */
    public stagedCutsceneList(): (StagedCutsceneFile & { quest: string })[] {
        return [...this.canon.keys()]
            .flatMap(questId =>
                this.stagingPlayers(questId).flatMap(player =>
                    this.cutsceneFiles(questId, player)
                        .filter(file => file.status === 'staged')
                        .map(file => ({ ...file, quest: questId })),
                ),
            )
            .sort((a, b) => a.stagedAt - b.stagedAt);
    }

    /**
     * The keeper makes a staged cutscene canon: written to `cutscenes/<id>.json` in the quest's folder. A beat that
     * names it can only be merged once it is.
     */
    public mergeCutscene(questId: string, player: string, cutsceneId: string): Finding[] {
        const loaded = this.requireQuest(questId);
        const file = this.cutsceneFiles(questId, player).find(
            candidate => candidate.cutscene.id === cutsceneId && candidate.status === 'staged',
        );
        if (!file) {
            throw new Error(`no staged cutscene ${cutsceneId} for ${player} in ${questId}`);
        }
        const merged = new DynamicQuest(loaded.quest.saga, [...loaded.quest.list], [], [...loaded.quest.cutscenes, file.cutscene]);
        const errors = validateQuest(merged, this.catalog).filter(finding => finding.severity === 'error');
        if (errors.length > 0) {
            return errors;
        }

        const directory = join(loaded.directory, 'cutscenes');
        mkdirSync(directory, { recursive: true });
        writeFileSync(join(directory, `${cutsceneId}.json`), `${JSON.stringify(file.cutscene, null, 4)}\n`);
        rmSync(join(this.cutsceneStagingDirectory(questId, player), `${cutsceneId}.json`));
        this.canon.set(questId, { ...loaded, quest: merged });
        this.forget(questId);
        this.reopenDeferred(questId, `cutscene ${cutsceneId} was merged`);
        this.hooks.playChanged?.();
        return [];
    }

    /** The keeper takes a staged cutscene out of play, with the reason; the game master sees it in `dq_cutscene list`. */
    public rejectCutscene(questId: string, player: string, cutsceneId: string, reason: string): void {
        const file = this.cutsceneFiles(questId, player).find(
            candidate => candidate.cutscene.id === cutsceneId && candidate.status === 'staged',
        );
        if (!file) {
            throw new Error(`no staged cutscene ${cutsceneId} for ${player} in ${questId}`);
        }
        file.status = 'rejected';
        file.reason = reason;
        writeFileSync(join(this.cutsceneStagingDirectory(questId, player), `${cutsceneId}.json`), `${JSON.stringify(file, null, 4)}\n`);
        this.perPlayer.delete(`${player}|${questId}`);
    }

    /** The cutscenes staged for one player and still in play. */
    private stagedCutscenes(questId: string, player: string): QuestCutscene[] {
        return this.cutsceneFiles(questId, player)
            .filter(file => file.status === 'staged')
            .map(file => file.cutscene);
    }

    private cutsceneFiles(questId: string, player: string): StagedCutsceneFile[] {
        const directory = this.cutsceneStagingDirectory(questId, player);
        if (!existsSync(directory)) {
            return [];
        }
        return readdirSync(directory)
            .filter(name => name.endsWith('.json'))
            .sort()
            .map(name => StagedCutsceneSchema.parse(JSON.parse(readFileSync(join(directory, name), 'utf8'))) as StagedCutsceneFile);
    }

    private cutsceneStagingDirectory(questId: string, player: string): string {
        return join(this.stagingDirectory(questId, player), 'cutscenes');
    }

    /** Every staged beat a player may already be playing: the plugin's hooks must listen for what they need. */
    public stagedBeats(): Beat[] {
        return this.staged().map(file => file.beat);
    }

    /** Takes a staged beat out of play. The player it was written for keeps it in their journal and history. */
    public reject(questId: string, player: string, beatId: string, reason: string): void {
        const file = this.requireStaged(questId, player, beatId);
        file.status = 'rejected';
        file.reason = reason;
        writeFileSync(join(this.stagingDirectory(questId, player), `${beatId}.json`), `${JSON.stringify(file, null, 4)}\n`);

        const waiting = this.list({ status: 'ruling' }).filter(record => record.quest === questId && record.beat === beatId);
        const own = this.frontiers.get(file.frontier);
        for (const record of [...(own ? [own] : []), ...waiting]) {
            record.status = 'queued';
            record.reason = `rejected: ${reason}`;
            delete record.beat;
            delete record.stagedBy;
        }
        this.writeQueue();
        this.perPlayer.delete(`${player}|${questId}`);
        // Items only the rejected beat brought in stop existing
        this.hooks.playChanged?.();
    }

    /**
     * After a merge, every other player's open frontier the merged beat answers is answered: those waiting on the
     * keeper's ruling, and those queued, claimed or deferred before the beat was staged. A player waiting at one is
     * told.
     */
    private resolveWith(questId: string, author: string, beat: Beat): void {
        for (const record of this.list()) {
            if (
                record.quest !== questId ||
                record.player === author ||
                !['queued', 'claimed', 'deferred', 'ruling'].includes(record.status)
            ) {
                continue;
            }
            const answers =
                record.status === 'ruling'
                    ? record.beat === beat.id
                    : this.entryProblem(record, this.questFor(record.player, questId), beat) === null;
            if (!answers) {
                continue;
            }
            record.status = 'staged';
            record.beat = beat.id;
            delete record.stagedBy;
            if (record.priority === 'waiting') {
                this.hooks.answered?.(record, beat);
            }
        }
        this.writeQueue();
    }

    /** Another player's staged beat that already answers this frontier, if there is one. */
    private pendingAnswer(record: FrontierRecord): { player: string; beat: Beat } | null {
        const quest = this.questFor(record.player, record.quest);
        for (const player of this.stagingPlayers(record.quest)) {
            if (player === record.player) {
                continue;
            }
            for (const file of this.stagedFiles(record.quest, player)) {
                if (
                    file.status === 'staged' &&
                    this.entryProblem(record, quest, file.beat) === null &&
                    !spineProblem(actsOf(quest, file.beat, record), quest, file.beat)
                ) {
                    return { player, beat: file.beat };
                }
            }
        }
        return null;
    }

    /** Why a beat cannot answer this frontier, or null when it can. */
    private entryProblem(record: FrontierRecord, quest: DynamicQuest, beat: Beat): string | null {
        const frontier = record.frontier;
        const entry = beat.entry;
        if (frontier.kind === 'option') {
            if (!('after' in entry) || entry.after.beat !== frontier.beat || entry.after.option !== frontier.option) {
                return `this frontier needs entry { "after": { "beat": "${frontier.beat}", "option": "${frontier.option}" } }`;
            }
            return null;
        }

        if (!('on' in entry) || quest.triggerKey(entry.on) !== quest.triggerKey(frontier.trigger)) {
            return `this frontier needs entry.on ${JSON.stringify(frontier.trigger)}`;
        }
        if (!entry.acts || !entry.acts.includes(frontier.act)) {
            return `entry.acts must name act ${frontier.act}, the act the player is in`;
        }

        const live = this.hooks.conditionsFor?.(record.player, quest) ?? null;
        const flagsOnly = (condition: Condition) => {
            if ('flag' in condition) {
                return record.state.flags.includes(condition.flag);
            }
            if ('notFlag' in condition) {
                return !record.state.flags.includes(condition.notFlag);
            }
            if ('ending' in condition) {
                return record.state.ending === condition.ending;
            }
            return true;
        };
        const failing = (entry.when ?? []).filter(condition => !(live ?? flagsOnly)(condition));
        if (failing.length > 0) {
            return `entry.when does not hold for the player who reached this frontier: ${JSON.stringify(failing)}`;
        }
        return null;
    }

    /**
     * An item the beat brings in that another player's staged beat already brings in as something else. A quest
     * item's key is the quest's and its id, the same for every player, so one id is one item: the same declaration
     * may be staged by two, a different one is refused, as a beat id is.
     */
    private itemClash(questId: string, player: string, beat: Beat): string | null {
        for (const other of this.stagingPlayers(questId).filter(candidate => candidate !== player)) {
            for (const file of this.stagedFiles(questId, other).filter(candidate => candidate.status === 'staged')) {
                for (const item of beat.items ?? []) {
                    const theirs = file.beat.items?.find(candidate => candidate.id === item.id);
                    if (theirs && JSON.stringify(theirs) !== JSON.stringify(item)) {
                        return `item ${item.id} is staged for another player as something else (beat ${file.beat.id}); choose another id`;
                    }
                }
            }
        }
        return null;
    }

    private beatIdTaken(questId: string, beatId: string): boolean {
        if (this.requireQuest(questId).quest.beat(beatId)) {
            return true;
        }
        return this.stagingPlayers(questId).some(player => existsSync(join(this.stagingDirectory(questId, player), `${beatId}.json`)));
    }

    private forget(questId: string): void {
        for (const key of [...this.perPlayer.keys()]) {
            if (key.endsWith(`|${questId}`)) {
                this.perPlayer.delete(key);
            }
        }
    }

    private requireQuest(questId: string): LoadedQuest {
        const loaded = this.canon.get(questId);
        if (!loaded) {
            throw new Error(`no dynamic quest ${questId}`);
        }
        return loaded;
    }

    private requireStaged(questId: string, player: string, beatId: string): StagedFile {
        const file = this.stagedFiles(questId, player).find(candidate => candidate.beat.id === beatId);
        if (!file || file.status !== 'staged') {
            throw new Error(`no staged beat ${beatId} for ${player} in ${questId}`);
        }
        return file;
    }

    private stagingDirectory(questId: string, player: string): string {
        return join(this.stagingRoot, questFolder(questId), player);
    }

    private stagingPlayers(questId: string): string[] {
        const directory = join(this.stagingRoot, questFolder(questId));
        return existsSync(directory)
            ? readdirSync(directory, { withFileTypes: true })
                  .filter(entry => entry.isDirectory())
                  .map(entry => entry.name)
            : [];
    }

    private stagedFiles(questId: string, player: string): StagedFile[] {
        const directory = this.stagingDirectory(questId, player);
        if (!existsSync(directory)) {
            return [];
        }
        return readdirSync(directory)
            .filter(name => name.endsWith('.json'))
            .sort()
            .map(name => StagedFileSchema.parse(JSON.parse(readFileSync(join(directory, name), 'utf8'))) as StagedFile);
    }

    private queueFile(): string {
        return join(this.stagingRoot, 'frontiers.json');
    }

    private readQueue(): FrontierRecord[] {
        return existsSync(this.queueFile()) ? (JSON.parse(readFileSync(this.queueFile(), 'utf8')) as FrontierRecord[]) : [];
    }

    private writeQueue(): void {
        mkdirSync(this.stagingRoot, { recursive: true });
        writeFileSync(this.queueFile(), `${JSON.stringify([...this.frontiers.values()], null, 2)}\n`);
    }

    private now(): number {
        return this.hooks.now?.() ?? Date.now();
    }
}

const StagedFileSchema = z.object({
    beat: Beat,
    frontier: z.string(),
    player: z.string(),
    stagedAt: z.number(),
    status: z.enum(['staged', 'rejected']),
    reason: z.string().optional(),
});

const StagedCutsceneSchema = z.object({
    cutscene: QuestCutscene,
    player: z.string(),
    stagedAt: z.number(),
    status: z.enum(['staged', 'rejected']),
    reason: z.string().optional(),
});

const error = (where: string, message: string): Finding => ({ severity: 'error', where, message });

const schemaFindings = (prefix: string, issues: { path: PropertyKey[]; message: string }[]): Finding[] =>
    issues.map(issue => error(`${prefix}.${issue.path.join('.') || '(root)'}`, issue.message));

export const questFolder = (questId: string): string => questId.replace(/[^a-z0-9_]/g, '_');

/** One player's frontier, the same id every time they reach it. */
export const frontierId = (player: string, frontier: Frontier): string => {
    const key =
        frontier.kind === 'option'
            ? `${frontier.quest}|after|${frontier.beat}/${frontier.option}|${player}`
            : `${frontier.quest}|on|${JSON.stringify(frontier.trigger)}|${frontier.act}|${[...frontier.flags].sort().join(',')}|${player}`;
    return createHash('sha1').update(key).digest('hex').slice(0, 12);
};

/**
 * The acts a beat can play in: the one its frontier was reached in, when it answers one; otherwise those its entry
 * names, an option's being its parent's (all of them, the not-started act 0 included, where nothing narrows them).
 */
const actsOf = (quest: DynamicQuest, beat: Beat, record?: FrontierRecord, seen: Set<string> = new Set()): number[] => {
    if (record) {
        return [record.state.act];
    }
    const every = Array.from({ length: quest.saga.acts.length + 1 }, (_, act) => act);
    const entry = beat.entry;
    if ('on' in entry) {
        return entry.acts ?? every;
    }
    const parent = quest.beat(entry.after.beat);
    if (!parent || seen.has(parent.id)) {
        return every;
    }
    seen.add(beat.id);
    return actsOf(quest, parent, undefined, seen);
};

/**
 * A game master grows branches, not the spine: in any act it can play in, a beat may move the quest at most one act
 * forward, and may end it only from the last act.
 */
const spineProblem = (acts: number[], quest: DynamicQuest, beat: Beat): string | null => {
    const where = (act: number) => (acts.length === 1 ? `the player is in act ${act}` : `this beat can play in act ${act}`);
    for (const act of acts) {
        for (const effect of beat.effects ?? []) {
            if ('act' in effect && effect.act !== act && effect.act !== act + 1) {
                return `${where(act)}; a beat may move the quest to act ${act + 1} at most, not ${effect.act}`;
            }
            if ('complete' in effect && act !== quest.saga.acts.length) {
                return `the quest can only be completed from its last act (${quest.saga.acts.length}); ${where(act)}`;
            }
        }
    }
    return null;
};

/** What a reload compares to tell whether a quest changed: its saga, beats, cutscenes and world. */
const fingerprint = (loaded: LoadedQuest): string =>
    JSON.stringify([loaded.quest.saga, loaded.quest.list, loaded.quest.cutscenes, loaded.world]);

const failure = (where: string, message: string): StageResult => ({ staged: false, errors: [{ severity: 'error', where, message }] });
