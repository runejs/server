import { existsSync, readFileSync, readdirSync } from 'fs';
import { basename, join } from 'path';
import type { DynamicItemDeclaration } from '@engine/config/dynamic-items';
import type { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import {
    Beat,
    type CastMember,
    type Condition,
    type OwnSagaItem,
    QuestCutscene,
    Saga,
    type SagaItem,
    type Trigger,
    World,
    isOwnItem,
} from './schema';

/**
 * One dynamic quest as loaded from `data/quests/dynamic/<name>/`: the saga, and its beats indexed by where they are
 * entered from. The lookups are what make "the same steps give the same result": they depend only on the stored
 * beats, the act, the event and the conditions a beat declares.
 */
export class DynamicQuest {
    private readonly beats = new Map<string, Beat>();
    private readonly triggered = new Map<string, Beat[]>();
    private readonly continued = new Map<string, Beat>();
    /** For a beat another replaced, the beat that replaced it. */
    private readonly successors = new Map<string, string>();

    /** Every beat as read, duplicates included, so validation can see them. */
    public readonly list: readonly Beat[];
    /** The quest's cutscenes as written, cast members by role. */
    public readonly cutscenes: readonly QuestCutscene[];

    /**
     * @param archived Beats that no longer play but that a player's journal or history may still name: a staged beat
     * the keeper rejected. `beat(id)` finds them; no lookup returns them.
     * @param cutscenes The quest's cutscenes, `cutscenes/*.json`.
     */
    public constructor(
        public readonly saga: Saga,
        beats: Beat[],
        archived: Beat[] = [],
        cutscenes: readonly QuestCutscene[] = [],
    ) {
        this.list = beats;
        this.cutscenes = cutscenes;
        for (const beat of archived) {
            this.beats.set(beat.id, beat);
        }
        for (const beat of beats) {
            this.beats.set(beat.id, beat);
            if (beat.supersedes) {
                this.successors.set(beat.supersedes, beat.id);
            }
        }
        // Only the newest version of a beat is looked up; continuations are keyed by a beat's first version, so a
        // conversation in an old version and one in the new find the same beats after an option.
        for (const beat of beats) {
            if (this.successors.has(beat.id)) {
                continue;
            }
            const entry = beat.entry;
            if ('after' in entry) {
                this.continued.set(continuationKey(this.firstVersion(entry.after.beat), entry.after.option), beat);
                continue;
            }

            const key = this.triggerKey(entry.on);
            const slot = this.triggered.get(key) ?? [];
            slot.push(beat);
            this.triggered.set(key, slot);
        }

        for (const slot of this.triggered.values()) {
            slot.sort(bySpecificity);
        }
    }

    public get id(): string {
        return this.saga.id;
    }

    public beat(id: string): Beat | undefined {
        return this.beats.get(id);
    }

    /**
     * A cutscene as the runner plays it: each cast member stands in as their NPC. Undefined when there is no such
     * cutscene, or it names a role the saga does not cast (the validator reports both).
     */
    public cutscene(id: string): Cutscene | undefined {
        const written = this.cutscenes.find(cutscene => cutscene.id === id);
        if (!written) {
            return undefined;
        }
        const actors: NonNullable<Cutscene['actors']> = {};
        for (const [name, actor] of Object.entries(written.actors ?? {})) {
            const npc = actor.cast !== undefined ? this.cast(actor.cast)?.npc : actor.npc;
            if (!npc) {
                return undefined;
            }
            const { cast: _role, ...rest } = actor;
            actors[name] = { ...rest, npc };
        }
        return { ...written, actors };
    }

    /** The newest version of a beat: the beat itself, or the last that replaced it. */
    public latest(id: string): Beat | undefined {
        let current = id;
        const seen = new Set<string>();
        while (this.successors.has(current) && !seen.has(current)) {
            seen.add(current);
            current = this.successors.get(current)!;
        }
        return this.beats.get(current);
    }

    /** Whether a newer version of this beat replaced it. */
    public superseded(id: string): boolean {
        return this.successors.has(id);
    }

    /** The first version of a beat, which every later version shares its continuations with. */
    public firstVersion(id: string): string {
        let current = id;
        const seen = new Set<string>();
        while (!seen.has(current)) {
            seen.add(current);
            const previous = this.beats.get(current)?.supersedes;
            if (!previous || !this.beats.has(previous)) {
                break;
            }
            current = previous;
        }
        return current;
    }

    public cast(role: string): CastMember | undefined {
        return this.saga.cast.find(member => member.role === role);
    }

    public castByNpc(npcKey: string): CastMember | undefined {
        return this.saga.cast.find(member => member.npc === npcKey);
    }

    /** The quest's items: the saga's, then those its beats bring in, in beat order. */
    public items(): SagaItem[] {
        return [...this.saga.items, ...this.list.flatMap(beat => beat.items ?? [])];
    }

    public sagaItem(id: string): SagaItem | undefined {
        return this.items().find(item => item.id === id);
    }

    /** The key of one of the quest's own items: the quest's id, a slash, the item's local id. */
    public ownItemKey(id: string): string {
        return `${this.saga.id}/${id}`;
    }

    /** The config key an item reference stands for: a saga item's key, or the reference itself. */
    public itemKey(ref: string): string {
        const item = this.sagaItem(ref);
        if (!item) {
            return ref;
        }
        return isOwnItem(item) ? this.ownItemKey(item.id) : item.item;
    }

    /** One of the quest's own items as the server declares it. */
    public itemDeclaration(item: OwnSagaItem): DynamicItemDeclaration {
        const { id, as: _as, replaces: _replaces, ...looks } = item;
        return { key: this.ownItemKey(id), ...looks };
    }

    /**
     * The beat that answers a trigger in an act: the most specific one whose conditions all hold. Beats that name
     * their acts come before beats for every act, then beats with more conditions, then by id, so the choice never
     * depends on load order.
     */
    public triggerBeat(act: number, trigger: Trigger, holds: (condition: Condition) => boolean): Beat | null {
        const slot = this.triggered.get(this.triggerKey(trigger)) ?? [];
        for (const beat of slot) {
            const entry = beat.entry;
            if ('after' in entry) {
                continue;
            }

            if (entry.acts && !entry.acts.includes(act)) {
                continue;
            }

            if ((entry.when ?? []).every(holds)) {
                return beat;
            }
        }

        return null;
    }

    /** The beat an option leads to, or null when nobody has written it yet: a frontier. */
    public continuation(beat: Beat, optionId: string): Beat | null {
        const option = beat.options?.find(candidate => candidate.id === optionId);
        if (option?.goto) {
            return this.latest(option.goto) ?? null;
        }

        return this.continued.get(continuationKey(this.firstVersion(beat.id), optionId)) ?? null;
    }

    /** A trigger as an index key, with items reduced to config keys so a saga id and its key are the same event. */
    public triggerKey(trigger: Trigger): string {
        if ('talk' in trigger) {
            return `talk:${trigger.talk}`;
        }

        if ('kill' in trigger) {
            return `kill:${trigger.kill}`;
        }

        if ('defeat' in trigger) {
            return `defeat:${trigger.defeat}`;
        }

        if ('object' in trigger) {
            return `object:${trigger.object}@${trigger.at.x},${trigger.at.y},${trigger.at.level ?? 0}/${trigger.option.toLowerCase()}`;
        }

        return `use:${this.itemKey(trigger.use)}>${trigger.on}`;
    }
}

const continuationKey = (beat: string, option: string): string => `${beat}/${option}`;

const bySpecificity = (a: Beat, b: Beat): number => {
    const entryA = a.entry;
    const entryB = b.entry;
    if ('after' in entryA || 'after' in entryB) {
        return 0;
    }

    const actsFirst = Number(entryB.acts !== undefined) - Number(entryA.acts !== undefined);
    if (actsFirst !== 0) {
        return actsFirst;
    }

    const moreConditions = (entryB.when?.length ?? 0) - (entryA.when?.length ?? 0);
    if (moreConditions !== 0) {
        return moreConditions;
    }

    return a.id.localeCompare(b.id);
};

/** Where quests are read from: `RUNEJS_DYNAMIC_QUESTS` when set (scene tests point it at fixtures), else the data folder. */
export const dynamicQuestRoot = (): string => process.env.RUNEJS_DYNAMIC_QUESTS || join('data', 'quests', 'dynamic');

export interface LoadedQuestFiles {
    directory: string;
    quest: DynamicQuest | null;
    /** `world.json`, or a world with no areas when the quest has none. */
    world: World;
    problems: string[];
}

/** A quest without `world.json` listens nowhere. */
export const emptyWorld = (): World => ({ areas: [] });

/**
 * Reads one quest directory: `saga.json`, `beats/*.json` (each file one beat or a list of beats), `cutscenes/*.json`
 * (one cutscene each, named after its id) and, when the quest listens anywhere, `world.json`. A file that does not parse or does not match the schema is a problem and
 * the quest is not loaded; the problems name the file and the field.
 */
export const readQuestDirectory = (directory: string): LoadedQuestFiles => {
    const problems: string[] = [];
    const sagaFile = join(directory, 'saga.json');
    const saga = parseFile(sagaFile, Saga, problems);

    const beats: Beat[] = [];
    const beatDirectory = join(directory, 'beats');
    if (existsSync(beatDirectory)) {
        for (const file of readdirSync(beatDirectory)
            .filter(name => name.endsWith('.json'))
            .sort()) {
            const path = join(beatDirectory, file);
            const parsed = parseFile(path, Beat.or(Beat.array()), problems);
            if (parsed) {
                beats.push(...(Array.isArray(parsed) ? parsed : [parsed]));
            }
        }
    }

    const worldFile = join(directory, 'world.json');
    const world = existsSync(worldFile) ? parseFile(worldFile, World, problems) : emptyWorld();

    const cutscenes: QuestCutscene[] = [];
    const cutsceneDirectory = join(directory, 'cutscenes');
    if (existsSync(cutsceneDirectory)) {
        for (const file of readdirSync(cutsceneDirectory)
            .filter(name => name.endsWith('.json'))
            .sort()) {
            const path = join(cutsceneDirectory, file);
            const parsed = parseFile(path, QuestCutscene, problems);
            if (parsed && parsed.id !== basename(file, '.json')) {
                problems.push(`${path}: id: ${parsed.id} is not the file's name; a cutscene's file is named <id>.json`);
            } else if (parsed) {
                cutscenes.push(parsed);
            }
        }
    }

    if (!saga || !world || problems.length > 0) {
        return { directory, quest: null, world: world ?? emptyWorld(), problems };
    }

    return { directory, quest: new DynamicQuest(saga, beats, [], cutscenes), world, problems };
};

/** Every quest directory under the root. */
export const readQuestDirectories = (root: string = dynamicQuestRoot()): LoadedQuestFiles[] => {
    if (!existsSync(root)) {
        return [];
    }

    return readdirSync(root, { withFileTypes: true })
        .filter(entry => entry.isDirectory() && existsSync(join(root, entry.name, 'saga.json')))
        .map(entry => entry.name)
        .sort()
        .map(name => readQuestDirectory(join(root, name)));
};

interface Schema<T> {
    safeParse(
        input: unknown,
    ): { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
}

function parseFile<T>(path: string, schema: Schema<T>, problems: string[]): T | null {
    let json: unknown;
    try {
        json = JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
        problems.push(`${path}: ${(error as Error).message}`);
        return null;
    }

    const result = schema.safeParse(json);
    if (!result.success) {
        for (const issue of result.error.issues) {
            problems.push(`${path}: ${issue.path.join('.') || '(root)'}: ${issue.message}`);
        }

        return null;
    }

    return result.data;
}
