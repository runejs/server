import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';

/**
 * A player's way through the Mage Arena, kept in the save: 2004scape's `%magearena` stages, and the casts of each god
 * spell made in the arena (its `%saramage`, `%guthmage`, `%zamomage`), a hundred of which free a spell for use
 * anywhere.
 */
export enum ArenaStage {
    NotStarted = 0,
    Started = 1,
    Ogre = 2,
    Arachnid = 3,
    Ethereal = 4,
    Demon = 5,
    Complete = 6,
    PrayedAtStatue = 7,
    StaffGiven = 8,
}

export const GOD_SPELLS = ['rs:saradomin_strike', 'rs:claws_of_guthix', 'rs:flames_of_zamorak'] as const;
export type GodSpell = (typeof GOD_SPELLS)[number];

export interface MageArenaSave {
    stage: ArenaStage;
    // Casts of each god spell inside the arena, up to the hundred that free it
    casts: Partial<Record<GodSpell, number>>;
}

const SAVED = 'mageArena';

export const mageArenaOf = (player: Player): MageArenaSave => {
    const saved = player.savedMetadata[SAVED] as MageArenaSave | undefined;
    if (saved && typeof saved.stage === 'number') {
        saved.casts ??= {};
        return saved;
    }
    const fresh: MageArenaSave = { stage: ArenaStage.NotStarted, casts: {} };
    player.savedMetadata[SAVED] = fresh;
    return fresh;
};

export const arenaStageOf = (player: Player): ArenaStage => mageArenaOf(player).stage;

export const setArenaStage = (player: Player, stage: ArenaStage): void => {
    mageArenaOf(player).stage = stage;
};

/**
 * The arena itself, inside its walls: 2004scape's `mage_arena` coordinate pairs (four rectangles on the ground).
 */
const ARENA: [number, number, number, number][] = [
    [3084, 3919, 3126, 3944],
    [3088, 3944, 3123, 3948],
    [3093, 3949, 3118, 3953],
    [3089, 3914, 3121, 3918],
];

export const inMageArena = (position: Position): boolean =>
    position.level === 0 && ARENA.some(([x1, y1, x2, y2]) => position.x >= x1 && position.x <= x2 && position.y >= y1 && position.y <= y2);
