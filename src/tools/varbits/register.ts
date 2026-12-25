/** A variable of the client's: a varbit by its number, a whole varp as "varp 492". */
export type Variable = number | string;

/**
 * known-varbits.json: every variable the cache's objects and NPCs change by, by who sets it or why nothing does. The variables a quest
 * sends (its `varps`) are asked of the quest and not listed.
 */
export interface KnownVarbits {
    /** Set by a plugin's own code: the file that does. A whole varp stands for every varbit in it. */
    set: Record<string, Variable[]>;
    /** Sent by a quest, by what the player has done and not by the stage: the quest's name. */
    byDeed: Record<string, Variable[]>;
    /** Not set and should be: what a player meets. */
    wrong: Record<string, Variable[]>;
    /** Not set because the quest is not here: its name in the cache's quest tab. Once there is a quest of that name, its variables have to be set. */
    quests: Record<string, Variable[]>;
    /** Not set because the system, the event or the place is not here: its name. */
    others: Record<string, Variable[]>;
    /**
     * What a quest of ours changes by a variable but no player ever sees, by why: "NPC 3289" for one that stands nowhere, "object 17431 as
     * 17429" for a look none of the quest's stages gives it.
     */
    unseen: Record<string, string[]>;
}

const UNSET = ['wrong', 'quests', 'others'] as const;
export const SECTIONS = ['set', 'byDeed', ...UNSET, 'unseen'] as const;

/** A variable something in the cache changes by. */
export interface Changing {
    variable: Variable;
    /** The varp it is, or is part of. */
    varp: number;
    /** What changes by it: "object 2843". */
    things: string[];
    /** The looks of each of them, where they are asked for. */
    looks?: Looks[];
}

/** What an object or NPC is at each value of its variable: the number of an object or NPC, or -1 for nothing. */
export interface Looks {
    thing: string;
    byValue: number[];
    /** Whether it is on the map, or spawned. */
    stands: boolean;
}

/** A quest the server has, with every value it sends for each of its variables, from its start to its end. */
export interface QuestValues {
    name: string;
    /** Its name in the cache's quest tab: "Digsite Quest". */
    tabName?: string;
    sends: Map<Variable, Set<number>>;
}

export interface Findings {
    known: KnownVarbits;
    changing: Changing[];
    quests: QuestValues[];
    /** Whether a file is there and sets some variable. */
    setsSome: (file: string) => boolean;
}

const wholeVarp = (varp: number): string => `varp ${varp}`;
const named = (variable: Variable): string => (typeof variable === 'number' ? `varbit ${variable}` : variable);
/** A quest's name without what two spellings of it differ in: "The Dig Site", "Digsite Quest". */
const plain = (name: string): string =>
    name
        .toLowerCase()
        .replace(/\b(the|quest)\b/g, '')
        .replace(/[^a-z0-9]/g, '');

/** Whether something sets a variable, by itself or with its whole varp. */
const setBy = ({ known, quests }: Pick<Findings, 'known' | 'quests'>): ((changing: Changing) => boolean) => {
    const set = new Set([...Object.values(known.set).flat(), ...quests.flatMap(({ sends }) => [...sends.keys()])]);
    return ({ variable, varp }) => set.has(variable) || set.has(wholeVarp(varp));
};

/**
 * What the cache has for the quests here and no player sees: a thing that changes by a variable one of them sends and stands nowhere, or a
 * look that none of the values it sends gives. What goes by the player's deeds is not told by the stages, so only where it stands is asked.
 */
const unseenOf = (changing: Changing[], quests: QuestValues[], deeds: Set<Variable>): { quest: string; what: string; says: string }[] =>
    changing.flatMap(({ variable, looks = [] }) => {
        const senders = quests.filter(({ sends }) => sends.has(variable));
        if (!senders.length) {
            return [];
        }
        const quest = senders.map(({ name }) => name).join(' and ');
        const values = senders.flatMap(({ sends }) => [...sends.get(variable)!]);
        return looks.flatMap(({ thing, byValue, stands }) => {
            if (!stands) {
                return [{ quest, what: thing, says: `${quest} changes ${thing}, which stands nowhere` }];
            }
            const shown = new Set(values.map(value => byValue[value] ?? -1));
            return deeds.has(variable)
                ? []
                : [...new Set(byValue)]
                      .filter(look => !shown.has(look))
                      .map(look => {
                          const what = `${thing} as ${look === -1 ? 'nothing' : look}`;
                          return { quest, what, says: `${quest} never shows ${what} (${named(variable)} at ${byValue.indexOf(look)})` };
                      });
        });
    });

/**
 * What is wrong, in words: nothing sets a variable and no reason is given, a quest sends one that never changes or never shows
 * all that changes by it, or the list has what is not there. The last also tells a cache that was read only in part.
 */
export const faults = ({ known, changing, quests, setsSome }: Findings): string[] => {
    const isSet = setBy({ known, quests });
    const here = new Map(quests.flatMap(({ name, tabName }) => [name, tabName ?? name].map(called => [plain(called), name])));
    const reasons = new Map(
        UNSET.flatMap(section => Object.entries(known[section]).flatMap(([why, list]) => list.map(v => [v, { section, why }]))),
    );
    const deeds = new Set(Object.values(known.byDeed).flat());

    const unset = changing
        .filter(one => !isSet(one))
        .flatMap(({ variable, things }) => {
            const reason = reasons.get(variable);
            const what = `${named(variable)} (${things.slice(0, 3).join(', ')}${things.length > 3 ? ` and ${things.length - 3} more` : ''})`;
            if (!reason) {
                return [`nothing sets ${what}`];
            }
            const quest = reason.section === 'quests' && here.get(plain(reason.why));
            return quest ? [`${quest} is here, and nothing sets its ${what}`] : [];
        });
    const inTheCache = new Set(changing.map(({ variable }) => variable));
    const gone = [...reasons]
        .filter(([variable]) => !inTheCache.has(variable))
        .map(([variable, { why }]) => `nothing in the cache changes by ${named(variable)}, listed under "${why}"`);
    const still = quests.flatMap(({ name, sends }) =>
        [...sends]
            .filter(([variable, values]) => inTheCache.has(variable) && values.size < 2 && !deeds.has(variable))
            .map(([variable, values]) => `${name} sends ${named(variable)} as ${[...values].join()} at every stage`),
    );
    const idle = Object.keys(known.set)
        .filter(file => !setsSome(file))
        .map(file => `${file} sets no variable any more, and is listed as setting ${known.set[file].map(named).join(', ')}`);
    const unseen = unseenOf(changing, quests, deeds);
    const excused = Object.values(known.unseen).flat();
    const hidden = unseen.filter(({ what }) => !excused.includes(what)).map(({ says }) => says);
    const seen = excused
        .filter(what => !unseen.some(one => one.what === what))
        .map(what => `${what} is listed as never seen, and nothing here says so any more`);
    return [...unset, ...still, ...hidden, ...idle, ...gone, ...seen];
};

/** The list without the reasons for what is set by now. */
export const trimmed = ({ known, changing, quests }: Omit<Findings, 'setsSome'>): KnownVarbits => {
    const set = new Set(changing.filter(setBy({ known, quests })).map(({ variable }) => variable));
    const left = (section: Record<string, Variable[]>): Record<string, Variable[]> =>
        Object.fromEntries(
            Object.entries(section)
                .map(([why, list]) => [why, list.filter(variable => !set.has(variable))] as const)
                .filter(([, list]) => list.length),
        );
    return { ...known, wrong: left(known.wrong), quests: left(known.quests), others: left(known.others) };
};

/** One heading a line, so that two branches that each shorten the list seldom touch the same one. */
export const written = (known: KnownVarbits): string => {
    const lines = (section: Record<string, Variable[]>): string =>
        Object.entries(section)
            .map(
                ([heading, list]) => `\n        ${JSON.stringify(heading)}: [${list.map(variable => JSON.stringify(variable)).join(', ')}]`,
            )
            .join(',');
    const section = (name: (typeof SECTIONS)[number]): string => {
        const headings = lines(known[name]);
        return `    "${name}": {${headings && `${headings}\n    `}}`;
    };
    return `{\n${SECTIONS.map(section).join(',\n')}\n}\n`;
};
