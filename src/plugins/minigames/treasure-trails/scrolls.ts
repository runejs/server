import { questMap } from '@engine/plugins/loader';
import type { Player } from '@engine/world/actor/player/player';
import data from '../../../../data/config/treasure-trails.json';

/** What data/config/treasure-trails.json has: the scrolls, by level, and what lies at the end of a trail. */

export interface Tile {
    x: number;
    y: number;
    level: number;
}

/** Something somebody says, and how. */
export interface Line {
    mood: string;
    line: string;
}

/** A question that must be answered before the next scroll comes, on a scroll of its own. */
export interface Challenge {
    scroll: number;
    text: string[];
    answer: number;
    /** What is said as it is handed over, by either of the two, and the box. */
    opening: (Line & { who: string })[];
    box: string;
    /** Who asks and answers, where it is not the one spoken to. */
    by?: string;
    ask: Line;
    right?: Line;
    wrong?: Line;
}

/** The pictures of the puzzle boxes. */
export type Picture = 'castle' | 'tree' | 'troll';

/** A puzzle to be solved for somebody before the next scroll comes. */
export interface Puzzle {
    box: number;
    picture: Picture;
    opening: Line;
    given: string;
    wrong: Line;
    right: Line;
}

/** Shut, to everybody: the key is on whoever the note on it hints at, while the scroll is carried. */
export interface Lock {
    key: number;
    from: string[];
    note: string;
}

export interface Scroll {
    /** The scroll's item. */
    scroll: number;
    /** What it says, line by line (a long one is wrapped), or the widget that is its map. */
    text?: string[];
    map?: number;
    /** Where the next one is: in one object, under the ground (as this casket). */
    search?: Tile & {
        object: number;
        lock?: Lock;
        /** Locked for another scroll's sake, and opened by this one without a key. */
        opens?: boolean;
        /** More of them close by, where nothing says which it is: any will do. */
        beside?: { object: number; x: number; y: number }[];
    };
    dig?: Tile;
    casket?: number;
    /** Or with somebody: by every form a player may see of them (Gabooty with his trading sticks, and without). */
    talk?: { npc: string | string[]; mood?: string; line?: string; box: string; challenge?: Challenge; puzzle?: Puzzle };
    /** Coordinates: the spade finds nothing without sextant, watch and chart. */
    sextant?: boolean;
    /** Who comes when it is dug for, and must be beaten first. */
    guardian?: 'zamorak' | 'saradomin';
    /** The quest without which nobody gets there. */
    quest?: string;
    /** A quest that opens the way there and is not in the game yet: nobody is sent there before it is. */
    waitsFor?: string;
    /** What takes a player there, where no way leads on foot: tools/ways only walks. */
    takenBy?: string;
}

export interface Reward {
    item: string;
    least?: number;
    most?: number;
}

export interface Rewards {
    least: number;
    most: number;
    rareOneIn: number;
    /** One place as likely as the next; where a place has several things, so are they. */
    ordinary: Reward[][];
    rare: string[];
}

export interface TrailLevel {
    mostSteps: number;
    rewards: Rewards;
    scrolls: Scroll[];
}

export type LevelName = 'easy' | 'medium' | 'hard';
export const levels: Record<LevelName, TrailLevel> = {
    easy: data.easy,
    medium: data.medium,
    // The JSON's words are plain strings to the compiler; treasure-trails.test.ts holds them to these
    hard: data.hard as unknown as TrailLevel,
};
export const levelNames = Object.keys(levels) as LevelName[];

export interface Found {
    level: LevelName;
    scroll: Scroll;
}

const byItem = new Map<number, Found>(
    levelNames.flatMap(level =>
        levels[level].scrolls.flatMap(scroll =>
            [scroll.scroll, ...(scroll.casket === undefined ? [] : [scroll.casket])].map((item): [number, Found] => [
                item,
                { level, scroll },
            ]),
        ),
    ),
);

/** The puzzle boxes, by item, with the picture in each. */
export const puzzles = new Map<number, Picture>(
    levelNames.flatMap(level =>
        levels[level].scrolls.flatMap(({ talk }): [number, Picture][] => (talk?.puzzle ? [[talk.puzzle.box, talk.puzzle.picture]] : [])),
    ),
);

/** The scroll an item is, or the one a casket was dug up for. */
export const scrollOf = (itemId: number): Found | undefined => byItem.get(itemId);

export const isTrailItem = (itemId: number): boolean => byItem.has(itemId);

/** Whether the player has a scroll or a trail's casket, carried or banked: there is only ever one. */
export const onTrail = (player: Player): boolean =>
    [player.inventory, player.bank].some(({ items }) => items.some(item => item && isTrailItem(item.itemId)));

/** The scroll of the player's trail, if they carry it (its casket does not count). */
export const carriedScroll = (player: Player): Found | undefined => {
    const item = player.inventory.items.find(each => each && byItem.get(each.itemId)?.scroll.scroll === each.itemId);
    return item ? byItem.get(item.itemId) : undefined;
};

/** Whether the quests that open the way to where a scroll sends are in the game. */
export const waysAreBuilt = ({ quest, waitsFor }: Scroll): boolean => [quest, waitsFor].every(id => id === undefined || id in questMap);

/** Whether a scroll may come to this player: nobody is sent where the server has no way, nor past a quest they must have done. */
export const canFollow = (player: Player, scroll: Scroll): boolean =>
    waysAreBuilt(scroll) && (scroll.quest === undefined || player.hasQuestRequirement(scroll.quest));

/** A scroll of a level for this player: any of them, one as likely as the next, and the last one too. */
export const drawScroll = (player: Player, level: LevelName, roll: () => number): Scroll => {
    const open = levels[level].scrolls.filter(scroll => canFollow(player, scroll));
    return open[Math.floor(roll() * open.length)];
};
