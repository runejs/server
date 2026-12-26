import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import { setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';

/**
 * What a player has done for Tai Bwo Wannai, and what each villager still has to give for it. Favour is counted in points, a
 * thousand at the most, and the 435 shows it as a percentage (interface 377) from the first swing of a machete until the player
 * leaves the village's surroundings (OSRS, captures 1858 and 1102). The variables, and what they mean, are Jagex's own: Tai Bwo's
 * varps 533 to 535, in OSRS under the same numbers.
 *
 * Ten villagers pay in trading sticks. One who has paid holds none, and has some again after six steps, one every 300 ticks
 * (Mod Ash, 10 December 2024): the same variable tells the client to show them with sticks in hand or without.
 */
export const VILLAGERS = {
    sharimika: 892,
    mamma_bufetta: 893,
    layleen: 894,
    karaday: 895,
    safta_doc: 896,
    gabooty: 897,
    fanellaman: 898,
    jagbakoba: 899,
    murcaily: 900,
    rionasta: 901,
} as const;
export type Villager = keyof typeof VILLAGERS;

interface Cleanup {
    points: number;
    /** Told by Murcaily what there is to do, cut some jungle, mended some fence, and been paid by him the first time. */
    told?: boolean;
    cut?: boolean;
    mended?: boolean;
    paid?: boolean;
    /** The steps each villager who has paid has left. */
    spent: Partial<Record<Villager, number>>;
}

const POINTS = 885;
const PERCENTAGE = 907;
export const FULL = 1000;
const HAS_STICKS = 1;
const STEPS = 6;
const STEP_TICKS = 300;
const OVERLAY = 377;
const STATE = 'taiBwoCleanup';

export const SURROUNDINGS: Area[] = [{ x: 2752, y: 3012, w: 84, h: 116 }];
export const isAbout = ({ position }: Player): boolean => SURROUNDINGS.some(area => areaContains(area, position));

export const cleanupOf = (player: Player): Cleanup => (player.savedMetadata[STATE] ??= { points: 0, spent: {} } satisfies Cleanup);

export const percentageOf = (player: Player): number => Math.floor((cleanupOf(player).points * 100) / FULL);
const showPoints = (player: Player): void => {
    setVarbit(player, POINTS, cleanupOf(player).points);
    setVarbit(player, PERCENTAGE, percentageOf(player));
};
/** "For those who have completed Jungle Potion there's still plenty to do" (Jagex, 1987): before it the villagers have not come back. */
const JUNGLE_POTION = 'rs:jungle_potion';
export const areBack = (player: Player): boolean => questStageReached(questProgressOf(player, JUNGLE_POTION), 'complete');
/** Whoever has done it, and has been told by Murcaily what there is to do. Favour won before the quest was asked for is kept until then. */
export const mayHelp = (player: Player): boolean => areBack(player) && !!cleanupOf(player).told;
const NOT_THERE = 0;
const showVillager = (player: Player, villager: Villager): void =>
    setVarbit(player, VILLAGERS[villager], areBack(player) ? HAS_STICKS + (cleanupOf(player).spent[villager] ?? 0) : NOT_THERE);

/** The ten as they are to this player; they come back as Trufitus has his potion. */
export const villagersReturn = (player: Player): void => {
    for (const villager of Object.keys(VILLAGERS) as Villager[]) {
        showVillager(player, villager);
    }
};

/** Those in whose client the counter is up. */
const counting = new WeakSet<Player>();
export const showFavour = (player: Player): void => {
    showPoints(player);
    if (!counting.has(player)) {
        counting.add(player);
        player.interfaceState.openScreenOverlayWidget(OVERLAY);
    }
};
export const hideFavour = (player: Player): void => {
    if (counting.delete(player)) {
        player.interfaceState.closeScreenOverlayWidget(OVERLAY);
    }
};

export const addFavour = (player: Player, points: number): void => {
    const cleanup = cleanupOf(player);
    if (cleanup.points === FULL) {
        return;
    }
    cleanup.points = Math.min(FULL, cleanup.points + points);
    showFavour(player);
    if (cleanup.points === FULL) {
        player.sendMessage('Your Favour total is now full, you cannot gain any more.');
        player.sendMessage('Talk to the villagers to get favour converted to trading sticks.');
    }
};

/** Turns points into sticks, one for one, and leaves the villager without any for a while. */
export const spendFavour = (player: Player, villager: Villager, points: number): void => {
    const cleanup = cleanupOf(player);
    cleanup.points -= points;
    cleanup.spent[villager] = STEPS;
    showPoints(player);
    showVillager(player, villager);
};

export const hasSticks = (player: Player, villager: Villager): boolean => !cleanupOf(player).spent[villager];

const gathering = new WeakSet<Player>();
/** Shows a player the village as it is to them, and lets the villagers gather sticks again for as long as they are in the world. */
export const keepVillage = async (player: Player): Promise<void> => {
    villagersReturn(player);
    if (gathering.has(player)) {
        return;
    }
    gathering.add(player);
    try {
        for (await activeWorld.ticks(STEP_TICKS); player.inWorld; await activeWorld.ticks(STEP_TICKS)) {
            const { spent } = cleanupOf(player);
            for (const villager of Object.keys(spent) as Villager[]) {
                const left = spent[villager]! - 1;
                if (left > 0) {
                    spent[villager] = left;
                } else {
                    delete spent[villager];
                }
                showVillager(player, villager);
            }
        }
    } finally {
        gathering.delete(player);
    }
};
