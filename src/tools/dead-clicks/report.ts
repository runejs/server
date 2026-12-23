import { readFileSync } from 'fs';
import type { Answer } from './answers';
import { TIERS } from './places';
import { type DeadClick, type Group, WORK } from './register';
import type { Scripted } from './scripts-377';

/** Where players get an item from, as far as the data says; `content` is a plugin that names it. */
export const ITEM_SOURCES = ['shop', 'drop', 'ground', 'content', 'made'] as const;
export type ItemSource = (typeof ITEM_SOURCES)[number];

export interface DeadItem {
    id: number;
    key: string;
    name: string;
    option: string;
    answer: Exclude<Answer, 'always'>;
    members: boolean;
    sources: ItemSource[];
    scripted: Scripted;
}

/** The data of the skills that make items: a plugin reads them there, and names none itself. */
export const MADE_BY = [
    'churning',
    'cooking',
    'cooking-recipes',
    'crafting',
    'drinks',
    'fishing',
    'fletching',
    'herblore',
    'utility-spells',
];

/** Which of the files name an item's key, so that players may come by it. */
export const itemSources = (files: Record<ItemSource, string[]>): ((key: string) => ItemSource[]) => {
    const named = Object.fromEntries(
        ITEM_SOURCES.map(source => {
            const keys = files[source].flatMap(file => readFileSync(file, 'utf8').match(/['"`][a-z]+:[\w/:]+['"`]/g) ?? []);
            return [source, new Set(keys.map(key => key.slice(1, -1)))];
        }),
    ) as Record<ItemSource, Set<string>>;
    return key => ITEM_SOURCES.filter(source => named[source].has(key));
};

export interface Facts {
    objects: number;
    squares: number;
    unread: number;
    npcs: number;
    items: number;
    tiles: number;
}

export interface Register {
    never: Group[];
    later: Group[];
    quest: Group[];
    items: DeadItem[];
    listNames: string[];
    facts: Facts;
}

const PLACES_SHOWN = 4;
const IDS_SHOWN = 24;

const cell = (text: string): string => text.replace(/\|/g, '\\|');
const idList = (ids: number[]): string =>
    ids.slice(0, IDS_SHOWN).join(', ') + (ids.length > IDS_SHOWN ? ` +${ids.length - IDS_SHOWN}` : '');
const placeList = ({ places }: Group): string =>
    places
        .slice(0, PLACES_SHOWN)
        .map(({ place, count, at }) => `${place} ${count} (${at.x},${at.y}${at.level ? `,${at.level}` : ''})`)
        .join('; ') + (places.length > PLACES_SHOWN ? `; +${places.length - PLACES_SHOWN} places` : '');

const table = (groups: Group[], listNames: string[]): string[] => {
    const npcs = groups.some(group => group.kind === 'npc');
    const spawns = npcs && listNames.length > 1 ? listNames : [];
    const heads = [
        '#',
        'Name',
        'Option',
        'Work',
        'Ids',
        ...TIERS,
        'Not reached',
        ...spawns.map(name => `On ${name}`),
        'LC 377 script',
        'Where',
    ];
    return [
        `| ${heads.join(' | ')} |`,
        `|${heads.map(() => '---').join('|')}|`,
        ...groups.map((group, i) => {
            const cells = [
                i + 1,
                cell(group.name),
                cell(group.option),
                group.work,
                idList(group.ids) + (group.unreachedIds.length ? ` (not reached: ${idList(group.unreachedIds)})` : ''),
                ...TIERS.map(tier => group.byTier[tier] || ''),
                group.unreached || '',
                ...spawns.map(name => group.lists[name] || ''),
                group.scripted,
                cell(placeList(group)),
            ];
            return `| ${cells.join(' | ')} |`;
        }),
    ];
};

const reachedOf = (group: Group): number => TIERS.reduce((sum, tier) => sum + group.byTier[tier], 0);

/** Items by name and option, those players can come by first, F2P ones ahead. */
const itemTable = (items: DeadItem[]): string[] => {
    const groups = new Map<string, DeadItem[]>();
    for (const item of items) {
        const key = `${item.name.toLowerCase()}|${item.option}`;
        groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    const rows = [...groups.values()].map(members => ({
        members,
        sources: ITEM_SOURCES.filter(source => members.some(item => item.sources.includes(source))),
        free: members.some(item => !item.members),
    }));
    rows.sort(
        (a, b) =>
            Number(b.free) - Number(a.free) || b.sources.length - a.sources.length || a.members[0].name.localeCompare(b.members[0].name),
    );
    return [
        '| # | Name | Option | Ids | World | From | LC 377 script |',
        '|---|---|---|---|---|---|---|',
        ...rows.map(({ members, sources, free }, i) => {
            const scripted = members.some(item => item.scripted === 'yes')
                ? 'yes'
                : members.some(item => item.scripted === 'no')
                  ? 'no'
                  : '-';
            const ids = idList([...new Set(members.map(item => item.id))].sort((a, b) => a - b));
            return `| ${i + 1} | ${cell(members[0].name)} | ${members[0].option} | ${ids} | ${free ? 'F2P' : 'members'} | ${sources.join(', ')} | ${scripted} |`;
        }),
    ];
};

const itemGroups = (items: DeadItem[]): number => new Set(items.map(item => `${item.name.toLowerCase()}|${item.option}`)).size;

const isFree = (group: Group): boolean => group.byTier['F2P town'] + group.byTier.F2P > 0;
const count = (groups: Group[]): string =>
    groups.length ? `${groups.length} (${groups.reduce((sum, group) => sum + reachedOf(group), 0)})` : '';

export const reportOf = ({ never, later, quest, items, listNames, facts }: Register): string => {
    const reached = never.filter(group => reachedOf(group) > 0);
    const of = (kind: Group['kind'], free: boolean): Group[] => reached.filter(group => group.kind === kind && isFree(group) === free);
    const unreached = (kind: Group['kind']): Group[] => never.filter(group => group.kind === kind && reachedOf(group) === 0);
    const dead = items.filter(item => item.answer === 'never');
    const had = dead.filter(item => item.sources.length);
    const none = dead.filter(item => !item.sources.length);
    const inQuests = items.filter(item => item.answer === 'quest');

    const sections: { title: string; text?: string; lines: string[] }[] = [
        { title: `Objects with some on F2P ground (${of('object', true).length} groups)`, lines: table(of('object', true), listNames) },
        { title: `NPCs with some on F2P ground (${of('npc', true).length} groups)`, lines: table(of('npc', true), listNames) },
        {
            title: `Items players can come by (${itemGroups(had)} groups)`,
            text: '"From": a shop, a drop, a ground spawn, or a plugin that names the item.',
            lines: itemTable(had),
        },
        { title: `Objects on members' ground only (${of('object', false).length} groups)`, lines: table(of('object', false), listNames) },
        { title: `NPCs on members' ground only (${of('npc', false).length} groups)`, lines: table(of('npc', false), listNames) },
        {
            title: `Later forms (${later.length} groups)`,
            text: "Shown only once a quest or a setting has changed the object or NPC, so not to a new player: a grown farming patch, a quest's scenery. Forms are grouped by the last word of their names.",
            lines: table(later, listNames),
        },
        {
            title: `Not known to be reached (${unreached('object').length} object and ${unreached('npc').length} NPC groups)`,
            text: "The walk found no way there: another quest's ground, an instance, or behind a door that is itself dead.",
            lines: [...table(unreached('object'), listNames), '', ...table(unreached('npc'), listNames)],
        },
        { title: `Items nothing in the data hands out (${itemGroups(none)} groups)`, lines: itemTable(none) },
        ...(quest.length || inQuests.length
            ? [
                  {
                      title: `Answered only during a quest (${quest.length} groups, ${itemGroups(inQuests)} of items)`,
                      text: "A hook answers at some stage of a quest and nothing does at the others, a new player's among them. Often right: check what 2006 said.",
                      lines: [...table(quest, listNames), '', ...itemTable(inQuests)],
                  },
              ]
            : []),
    ];
    return [
        '# Dead clicks: options the cache gives that nothing answers',
        '',
        'Generated by `npm run clicks:dead` (src/tools/dead-clicks): do not edit above the notes line, the next run replaces it.',
        'A click is dead when the engine\'s own matching finds no hook for it, so the player gets "Nothing interesting happens."',
        '',
        '## In short',
        '',
        'Groups of the same name and option that players reach, and in brackets how many they reach, wherever those stand: a group is F2P when some of it is.',
        '',
        '| Work | Objects, F2P | NPCs, F2P | Objects, members only | NPCs, members only |',
        '|---|---|---|---|---|',
        ...WORK.map(work => {
            const cells = [of('object', true), of('npc', true), of('object', false), of('npc', false)];
            return `| ${work} | ${cells.map(groups => count(groups.filter(group => group.work === work))).join(' | ')} |`;
        }),
        `| **All** | ${[of('object', true), of('npc', true), of('object', false), of('npc', false)].map(count).join(' | ')} |`,
        '',
        `Items players can come by: ${itemGroups(had)} groups. Checked: ${facts.objects} placed objects in ${facts.squares} map squares, ${facts.npcs} NPC spawns (${listNames.join(', ')}), ${facts.items} items.`,
        '',
        '## How to read it',
        '',
        "- **Order:** most in F2P towns first, then on other F2P ground, then in members' towns, then the rest.",
        '- **Work** is read off the option, as a help in handing groups out: `ways` (doors, ladders), `talk`, `services` (banks, shops, altars), `skills`, `farming`, `building`, `search`, `other`.',
        "- **F2P** is Lost City 377's list of free zones, its community's work: check near a border. A town is within 48 tiles of its map label.",
        `- **Reached** is an estimate: a walk over the engine's collision map from every tile the content names, through doors that open and up ladders that answer (${facts.tiles} tiles). It ignores quest, level and key requirements, so it reaches a little too much.`,
        '- **NPC counts** are those of the spawn list that has the most; each list has its own column.',
        '- **LC 377 script:** `yes`: Lost City 377 has a script for one of the ids, community work to port and check. `no` proves nothing. `-`: it has no such id.',
        '- **Not covered:** hooks that answer and then do nothing or say so themselves; options answered for a new player but not at a later quest stage; objects that content places; using items on things.' +
            (facts.unread ? ` ${facts.unread} map squares whose scenery could not be read.` : ''),
        '',
        ...sections.flatMap(({ title, text, lines }, i) => [`## ${i + 1}. ${title}`, '', ...(text ? [text, ''] : []), ...lines, '']),
    ].join('\n');
};

/** Every placed dead click, a line each, for whoever takes a group on. */
export const tsvOf = (clicks: DeadClick[]): string =>
    [
        ['kind', 'id', 'key', 'name', 'option', 'answer', 'later', 'x', 'y', 'level', 'ground', 'place', 'reached', 'lc377', 'lists'].join(
            '\t',
        ),
        ...clicks.map(click =>
            [
                click.kind,
                click.id,
                click.key ?? '',
                click.name,
                click.option,
                click.answer,
                click.later ? 'later' : '',
                click.at.x,
                click.at.y,
                click.at.level,
                click.tier,
                click.place,
                click.reached ? 'yes' : 'no',
                click.scripted,
                (click.lists ?? []).join(','),
            ].join('\t'),
        ),
        '',
    ].join('\n');
