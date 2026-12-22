import type { Answer } from './answers';
import { TIERS, type Tier, type Tile } from './places';
import type { Scripted } from './scripts-377';

/** One thing a player can click, with an option that nothing answers, or that only a quest does. */
export interface DeadClick {
    kind: 'object' | 'npc';
    id: number;
    /** An NPC's key. */
    key?: string;
    /** What it is a form of: the placed object's id, or the spawned NPC's. */
    base?: number;
    name: string;
    option: string;
    answer: Exclude<Answer, 'always'>;
    /** Shown so only once some quest or setting has changed it, not to a new player. */
    later: boolean;
    at: Tile;
    tier: Tier;
    place: string;
    reached: boolean;
    scripted: Scripted;
    /** Which spawn lists place it: an NPC's; an object is the map's. */
    lists?: string[];
}

/** What it takes to make an option work, roughly: which kind of seat would build it. */
export const WORK = ['ways', 'talk', 'services', 'skills', 'farming', 'building', 'search', 'other'] as const;
export type Work = (typeof WORK)[number];

const WORK_BY_OPTION: [Work, RegExp][] = [
    ['talk', /^(talk|speak)/],
    ['farming', /^(guide|inspect|rake|clear|harvest|take-seed|pay \(|prune)/],
    ['building', /^(build|remove|upgrade)/],
    [
        'services',
        /^(use|use-quickly|bank|collect|deposit|trade|exchange|repair|pay|pay-fare|travel|charter|teleport|heal|pray|pray-at|activate|bet)\b/,
    ],
    [
        'ways',
        /^(open|close|shut|climb|enter|exit|leave|go|pass|squeeze|push|pull|cross|jump|walk|swing|board|disembark|unlock|pick-lock|crawl|slide|step|ride|escape|descend|ascend)/,
    ],
    [
        'skills',
        /^(mine|prospect|chop|cut|pick|net|bait|cage|harpoon|lure|smelt|smith|spin|weave|cook|craft|fill|steal|pickpocket|attack|catch|check|dismantle|dig|milk|shear|fire|light|grind|operate|empty|dip|tan)/,
    ],
    ['search', /^(search|look|read|study|investigate|feel|view|listen|touch|knock|ring)/],
];

export const workOf = (option: string): Work => WORK_BY_OPTION.find(([, options]) => options.test(option))?.[0] ?? 'other';

export interface Group {
    kind: DeadClick['kind'];
    work: Work;
    name: string;
    option: string;
    /** The ones players reach, or all of them when they reach none. */
    ids: number[];
    /** The others, where players reach some. */
    unreachedIds: number[];
    placed: number;
    /** Reached ones, by how busy the ground is. */
    byTier: Record<Tier, number>;
    unreached: number;
    scripted: Scripted;
    /** The places with the most of them, busiest ground first. */
    places: { place: string; count: number; at: Tile }[];
    lists: Record<string, number>;
}

const NAMES_SHOWN = 6;

const idsOf = (clicks: DeadClick[]): number[] => [...new Set(clicks.map(click => click.id))].sort((a, b) => a - b);

const tilesOf = (clicks: DeadClick[]): number =>
    new Set(clicks.map(({ id, at, key, base }) => `${base ?? key ?? id}@${at.x},${at.y},${at.level}`)).size;

/** How many stand there: each once, whatever its forms; of NPCs, as many as the spawn list with the most has. */
const countOf = (clicks: DeadClick[]): number => {
    const lists = new Set(clicks.flatMap(click => click.lists ?? []));
    return lists.size ? Math.max(...[...lists].map(list => tilesOf(clicks.filter(click => click.lists!.includes(list))))) : tilesOf(clicks);
};

/**
 * What only shows once something has changed it (a farming patch grown, a quest's scenery): grouped by the object or
 * NPC it is a form of, as whoever builds one form builds them all.
 */
export const groupLaterForms = (clicks: DeadClick[]): Group[] =>
    groupBy(clicks, click => `${click.kind}|${click.option}|${click.name.split(/[ (]/).slice(-1)[0].toLowerCase()}`);

/**
 * The clicks by name and option, those most players meet first: the most reached ones in F2P towns, then on other F2P
 * ground, then in members' towns, then elsewhere; ones nobody is known to reach last.
 */
export const groupClicks = (clicks: DeadClick[]): Group[] =>
    groupBy(clicks, click => `${click.kind}|${click.name.toLowerCase()}|${click.option}`);

const groupBy = (clicks: DeadClick[], keyOf: (click: DeadClick) => string): Group[] => {
    const groups = new Map<string, DeadClick[]>();
    for (const click of clicks) {
        const key = keyOf(click);
        const members = groups.get(key);
        if (members) {
            members.push(click);
        } else {
            groups.set(key, [click]);
        }
    }
    return [...groups.values()]
        .map((members): Group => {
            const reached = members.filter(click => click.reached);
            const places = new Map<string, { place: string; clicks: DeadClick[]; at: Tile; rank: number }>();
            for (const click of reached.length ? reached : members) {
                const rank = TIERS.indexOf(click.tier);
                const entry = places.get(click.place);
                if (entry) {
                    entry.clicks.push(click);
                    entry.rank = Math.min(entry.rank, rank);
                } else {
                    places.set(click.place, { place: click.place, clicks: [click], at: click.at, rank });
                }
            }
            const lists: Record<string, number> = {};
            for (const list of new Set(members.flatMap(click => click.lists ?? []))) {
                lists[list] = tilesOf(members.filter(click => click.lists!.includes(list)));
            }
            const names = [...new Set(members.map(click => click.name))];
            const scripted = members.map(click => click.scripted);
            return {
                kind: members[0].kind,
                work: workOf(members[0].option),
                name:
                    names.length > NAMES_SHOWN
                        ? `${names.slice(0, NAMES_SHOWN).join(', ')} +${names.length - NAMES_SHOWN}`
                        : names.join(', '),
                option: members[0].option,
                ids: idsOf(reached.length ? reached : members),
                unreachedIds: reached.length ? idsOf(members).filter(id => !reached.some(click => click.id === id)) : [],
                placed: countOf(members),
                byTier: Object.fromEntries(TIERS.map(tier => [tier, countOf(reached.filter(click => click.tier === tier))])) as Record<
                    Tier,
                    number
                >,
                unreached: countOf(members.filter(click => !click.reached)),
                scripted: scripted.includes('yes') ? 'yes' : scripted.includes('no') ? 'no' : '-',
                places: [...places.values()]
                    .map(({ place, clicks: there, at, rank }) => ({ place, count: countOf(there), at, rank }))
                    .sort((a, b) => a.rank - b.rank || b.count - a.count)
                    .map(({ place, count, at }) => ({ place, count, at })),
                lists,
            };
        })
        .sort((a, b) => {
            for (const tier of TIERS) {
                if (a.byTier[tier] !== b.byTier[tier]) {
                    return b.byTier[tier] - a.byTier[tier];
                }
            }
            return b.placed - a.placed || a.name.localeCompare(b.name) || a.option.localeCompare(b.option);
        });
};
