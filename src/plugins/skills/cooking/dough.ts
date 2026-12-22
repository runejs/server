import type { Player } from '@engine/world/actor/player/player';

/** What dough can be mixed with, and what each leaves empty (Lost City 377's is_water_source and next_obj_stage). */
export const WATER_SOURCES: Record<string, string> = {
    'rs:bucket_of_water': 'rs:bucket',
    'rs:jug_of_water': 'rs:jug',
    'rs:bowl_of_water': 'rs:bowl',
};

/**
 * Mixes a pot of flour with water into `dough`, leaving the pot and what held the water (Lost City 377's dough.rs2).
 * Which dough, what is said, and whether there is room for it are the caller's. Answers whether both were there to mix.
 */
export const mixDough = (player: Player, flour: string, water: string, dough: string): boolean => {
    if (!player.inventory.has(flour) || !player.inventory.has(water)) {
        return false;
    }
    player.removeFirstItem(flour);
    player.removeFirstItem(water);
    for (const item of ['rs:pot', WATER_SOURCES[water], dough]) {
        player.giveItem(item);
    }
    return true;
};
