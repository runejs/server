import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { Beat, type CastMember, type Condition, Saga, type SagaItem, type Trigger } from './schema';

/**
 * One dynamic quest as loaded from `data/quests/dynamic/<name>/`: the saga, and its beats indexed by where they are
 * entered from. The lookups are what make "the same steps give the same result": they depend only on the stored
 * beats, the act, the event and the conditions a beat declares.
 */
export class DynamicQuest {
    private readonly beats = new Map<string, Beat>();
    private readonly triggered = new Map<string, Beat[]>();
    private readonly continued = new Map<string, Beat>();

    /** Every beat as read, duplicates included, so validation can see them. */
    public readonly list: readonly Beat[];

    /**
     * @param archived Beats that no longer play but that a player's journal or history may still name: a staged beat
     * the keeper rejected. `beat(id)` finds them; no lookup returns them.
     */
    public constructor(
        public readonly saga: Saga,
        beats: Beat[],
        archived: Beat[] = [],
    ) {
        this.list = beats;
        for (const beat of archived) {
            this.beats.set(beat.id, beat);
        }
        for (const beat of beats) {
            this.beats.set(beat.id, beat);
            const entry = beat.entry;
            if ('after' in entry) {
                this.continued.set(continuationKey(entry.after.beat, entry.after.option), beat);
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

    public cast(role: string): CastMember | undefined {
        return this.saga.cast.find(member => member.role === role);
    }

    public castByNpc(npcKey: string): CastMember | undefined {
        return this.saga.cast.find(member => member.npc === npcKey);
    }

    public sagaItem(id: string): SagaItem | undefined {
        return this.saga.items.find(item => item.id === id);
    }

    /** The config key an item reference stands for: a saga item's key, or the reference itself. */
    public itemKey(ref: string): string {
        return this.sagaItem(ref)?.item ?? ref;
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
            return this.beats.get(option.goto) ?? null;
        }

        return this.continued.get(continuationKey(beat.id, optionId)) ?? null;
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
    problems: string[];
}

/**
 * Reads one quest directory: `saga.json` and `beats/*.json`, each beat file one beat or a list of beats. A file
 * that does not parse or does not match the schema is a problem and the quest is not loaded; the problems name
 * the file and the field.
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

    if (!saga || problems.length > 0) {
        return { directory, quest: null, problems };
    }

    return { directory, quest: new DynamicQuest(saga, beats), problems };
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
