import { TIERS, type Tier } from '../dead-clicks/places';
import { FALLBACKS, FIELDS, type Field, type Monster, missingOf } from './monsters';
import type { Monsters377 } from './source-377';

/** A monster with where it stands: how often in each spawn list, how busy its busiest ground is, and the places' names. */
export interface Placed {
    monster: Monster;
    counts: number[];
    tier: Tier;
    /** How many stand in each place, and the first of them. */
    places: Map<string, { count: number; at: { x: number; y: number } }>;
    /** What it always leaves behind, by its drop table: the bones or ashes. */
    remains: string[];
}

const TITLES: Record<Field, string> = {
    attack: 'Attack level',
    strength: 'Strength level',
    defence: 'Defence level',
    hitpoints: 'Hitpoints',
    ranged: 'Ranged level (for one that shoots)',
    magic: 'Magic level (for one that casts)',
    speed: 'Attack speed',
    maxHit: 'Max hit',
    attackAnimation: 'Attack animation',
    blockAnimation: 'Block animation',
    deathAnimation: 'Death animation',
    attackSound: 'Attack sound',
    blockSound: 'Block sound',
    deathSound: 'Death sound',
    drops: 'Drop table',
    respawn: 'Respawn time',
    examine: 'Examine',
};
const SHORT: Record<Field, string> = {
    ...TITLES,
    attack: 'attack',
    strength: 'strength',
    defence: 'defence',
    hitpoints: 'hitpoints',
    ranged: 'ranged',
    magic: 'magic',
    speed: 'speed',
    maxHit: 'max hit',
    attackAnimation: 'attack anim',
    blockAnimation: 'block anim',
    deathAnimation: 'death anim',
    attackSound: 'attack sound',
    blockSound: 'block sound',
    deathSound: 'death sound',
    drops: 'drops',
    respawn: 'respawn',
    examine: 'examine',
};

const totalOf = ({ counts }: Placed): number => Math.max(...counts);
const isFree = ({ tier }: Placed): boolean => tier.startsWith('F2P');
const inOrder = (a: Placed, b: Placed): number =>
    TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || totalOf(b) - totalOf(a) || a.monster.id - b.monster.id;

const cell = (text: string): string => text.replace(/\|/g, '\\|');
/** The places it stands in, most first. */
const byCount = ({ places }: Placed): { name: string; count: number; at: { x: number; y: number } }[] =>
    [...places].map(([name, place]) => ({ name, ...place })).sort((a, b) => b.count - a.count);
const placesOf = (placed: Placed): string => {
    const [{ name, at }, ...rest] = byCount(placed);
    return `${name} (${at.x},${at.y})${rest.length ? ` +${rest.length}` : ''}`;
};
/** What the source has for a value nobody here gives, for whoever fixes it. */
const hint = (monster: Monster, field: Field, source: Monsters377): string => {
    if (field === 'drops' && source.remainsOf(monster.id) === null) {
        return `${SHORT[field]} [leaves no bones]`;
    }
    const has = source.valueOf(monster.id, field);
    return `${SHORT[field]}${has ? ` [${has.text}${has.id === undefined ? '' : ` ${has.id}`}]` : ''}`;
};

const row = (placed: Placed, last: string): string => {
    const { monster, counts, tier } = placed;
    return `| ${cell(monster.name)} | ${monster.level} | ${monster.id} | ${counts.join(' / ')} | ${tier} | ${cell(placesOf(placed))} | ${cell(last)} |`;
};
const table = (rows: string[], last: string, listNames: string[]): string[] =>
    rows.length
        ? [
              `| Monster | Level | Id | Spawned (${listNames.join(' / ')}) | Ground | Where most | ${last} |`,
              '|---|---|---|---|---|---|---|',
              ...rows,
          ]
        : ['None.'];

/** The remains the source gives where ours has none, or others. */
const remainsWanted = ({ monster, remains }: Placed, source: Monsters377): string | null => {
    const wanted = source.remainsOf(monster.id);
    return wanted && !remains.length ? wanted : null;
};

/** An animation or a sound of a human's on a monster that is none, which the source did not choose either: only its fallback. */
const borrowedOf = ({ monster }: Placed, source: Monsters377): Field[] =>
    source.has(monster.id) && !source.isHuman(monster.stand)
        ? FIELDS.filter(field => {
              const fallback = source.defaultOf(field);
              return fallback?.id !== undefined && monster.values[field]?.is === String(fallback.id) && !source.valueOf(monster.id, field);
          })
        : [];

/** How far the level its stats make may be from the one it shows before it is worth a look: Jagex's own are not all exact. */
const LEVEL_SLACK = 0.1;
const levelIsOff = ({ level, statsMake }: Monster): boolean => Math.abs(level - statsMake) > Math.max(2, level * LEVEL_SLACK);

export const reportOf = (all: Placed[], source: Monsters377, listNames: string[]): string => {
    const placed = [...all].sort(inOrder);
    const fighters = placed.filter(({ monster }) => monster.fights);
    const hollow = fighters.filter(({ monster }) => missingOf(monster).length > 0);
    const list = (monsters: Placed[], says: (placed: Placed) => string): string[] => monsters.map(each => row(each, says(each)));
    const missingText = ({ monster }: Placed): string =>
        missingOf(monster)
            .map(field => hint(monster, field, source))
            .join(', ');
    const bones = fighters.filter(each => remainsWanted(each, source));
    const borrowed = fighters.filter(each => borrowedOf(each, source).length > 0);
    const off = fighters.filter(({ monster }) => levelIsOff(monster));
    const spawned = (monsters: Placed[]): number => monsters.reduce((sum, each) => sum + totalOf(each), 0);
    const split = (monsters: Placed[]): [Placed[], Placed[]] => [monsters.filter(isFree), monsters.filter(each => !isFree(each))];

    /** How many kinds of these, and how many spawned, each list has: what a branch brings. */
    const perList = (monsters: Placed[]): string =>
        `${listNames
            .map((name, i) => {
                const here = monsters.filter(({ counts }) => counts[i] > 0);
                return `${name}: ${here.length} (${here.reduce((sum, { counts }) => sum + counts[i], 0)} spawned)`;
            })
            .join('; ')}.`;

    const perField = FIELDS.map(field => {
        const lacking = hollow.filter(({ monster }) => missingOf(monster).includes(field));
        const filled = lacking.filter(({ monster }) => source.valueOf(monster.id, field));
        return `| ${TITLES[field]} | ${lacking.length} | ${lacking.filter(isFree).length} | ${spawned(lacking)} | ${filled.length} | ${
            field === 'maxHit' ? 'what level 1 makes' : FALLBACKS[field]
        } |`;
    });
    const [freeHollow, membersHollow] = split(hollow);
    const cannot = placed.filter(({ monster }) => !monster.fights);

    return [
        '# Hollow monsters: what the attackable NPCs lack',
        '',
        'Generated by `npm run monsters:hollow` (src/tools/hollow-monsters): do not edit above the notes line, the next run replaces it.',
        '',
        `Every NPC some spawn list places that offers Attack or Fight, by its 435 id: ${placed.length} of them, ${spawned(placed)} spawned.`,
        'One row an id, so that it joins to other lists by it; `hollow-monsters.tsv` has all of them, hollow or not, with every value and',
        "whose word it is: `own`, its base NPC's, a preset's, `attacks` (each attack has its own), `worked out`, `fallback of the source`",
        '(ours has the number, but only because Lost City falls back on it where its config says nothing), or `nobody`.',
        '',
        '**[In brackets]**: what Lost City 377 has for the missing value, its name and our id for it. Community scripts, most values from 2004',
        'and 2005: something to check, not proof. No bracket: it says nothing either, and falls back too, or does not know the NPC.',
        'A level Lost City leaves out is 1 there as here, and right for the weakest; a monster it says leaves no bones may well drop nothing.',
        "**Not seen here**: monsters only code brings into the world (a quest's, a boss's guards), and what code does in place of config.",
        '',
        '## In short',
        '',
        `- **${cannot.length}** offer Attack and have no combat at all: "You can't attack this npc." ${cannot.filter(isFree).length} of them on F2P ground. ${perList(cannot)}`,
        `- **${hollow.length}** of the ${fighters.length} that fight lack something; ${freeHollow.length} on F2P ground. ${perList(hollow)}`,
        `- **${bones.length}** leave no bones or ashes though Lost City has them do so.`,
        `- **${borrowed.length}** that are not human move or sound like one, by a fallback nobody chose.`,
        `- **${off.length}** have stats that do not make their level.`,
        '',
        '| Value | Monsters without it | On F2P ground | Spawned | Lost City has one | What the game does meanwhile |',
        '|---|---|---|---|---|---|',
        ...perField,
        '',
        '## 1. Cannot be fought',
        '',
        ...table(
            list(cannot, each => (each.monster.values.examine?.is ? '' : 'no examine')),
            'Also',
            listNames,
        ),
        '',
        '## 2. Lack something, F2P ground',
        '',
        ...table(list(freeHollow, missingText), 'Missing', listNames),
        '',
        "## 3. Lack something, members' ground only",
        '',
        ...table(list(membersHollow, missingText), 'Missing', listNames),
        '',
        '## 4. Leave no bones or ashes, and Lost City says they do',
        '',
        ...table(
            list(bones, each => remainsWanted(each, source)!),
            'Lost City',
            listNames,
        ),
        '',
        "## 5. A human's animation or sound by fallback, on something that is not one",
        '',
        "By its stance's name in Lost City's packs. Ours has the number written out, but the source it came from never chose it.",
        '',
        ...table(
            list(borrowed, each =>
                borrowedOf(each, source)
                    .map(field => `${SHORT[field]} ${each.monster.values[field]!.is} (${source.defaultOf(field)!.text})`)
                    .join(', '),
            ),
            'Borrowed',
            listNames,
        ),
        '',
        '## 6. Stats that do not make the level it shows',
        '',
        `By the players' formula, more than 2 and more than ${LEVEL_SLACK * 100}% off. Not proof of a fault: Jagex set some levels by hand. A missing stat counts as its fallback.`,
        '',
        ...table(
            list(
                off,
                ({ monster: { values, statsMake } }) =>
                    `make ${statsMake}: ${(['attack', 'strength', 'defence', 'hitpoints', 'ranged', 'magic'] as const)
                        .filter(field => values[field])
                        .map(field => `${SHORT[field]} ${values[field]!.is ?? '-'}`)
                        .join(', ')}`,
            ),
            'Its stats',
            listNames,
        ),
        '',
    ].join('\n');
};

export const tsvOf = (all: Placed[], source: Monsters377, listNames: string[]): string =>
    [
        [
            ...['id', 'key', 'name', 'level', 'statsMake', 'ground', 'where', 'x', 'y'],
            ...listNames,
            ...['fights', 'missing', 'remains', 'remains377'],
            ...FIELDS.flatMap(field => [field, `${field}From`, `${field}377`]),
        ].join('\t'),
        ...[...all]
            .sort((a, b) => a.monster.id - b.monster.id || (a.monster.key < b.monster.key ? -1 : 1))
            .map(placed => {
                const { monster, tier, counts, remains } = placed;
                const [{ at }] = byCount(placed);
                const borrowed = borrowedOf(placed, source);
                const wanted = source.remainsOf(monster.id);
                return [
                    ...[monster.id, monster.key, monster.name, monster.level, monster.statsMake, tier],
                    byCount(placed)
                        .map(({ name, count }) => `${name} ${count}`)
                        .join('; '),
                    ...[at.x, at.y, ...counts, monster.fights ? 'yes' : 'no', missingOf(monster).join(',')],
                    ...[remains.join(','), wanted === undefined ? '?' : (wanted ?? 'none')],
                    ...FIELDS.flatMap(field => {
                        const value = monster.values[field];
                        const from = borrowed.includes(field)
                            ? 'fallback of the source'
                            : (value?.from ?? (value?.is === undefined ? 'nobody' : 'own'));
                        return value ? [value.is ?? '', from, source.valueOf(monster.id, field)?.text ?? ''] : ['', '-', ''];
                    }),
                ].join('\t');
            }),
        '',
    ].join('\n');
