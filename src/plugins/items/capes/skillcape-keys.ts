/**
 * The skillcapes by skill, untrimmed and trimmed, by key. Trimmed capes are the ones a player with a second 99 wears;
 * the emotes and the equip hooks read both.
 */
export const SKILL_CAPES: Record<string, { untrimmed: string; trimmed?: string }> = {
    attack: { untrimmed: 'rs:attack_cape', trimmed: 'rs:attack_cape_t' },
    strength: { untrimmed: 'rs:strength_cape', trimmed: 'rs:strength_cape_t' },
    defence: { untrimmed: 'rs:defence_cape', trimmed: 'rs:defence_cape_t' },
    ranged: { untrimmed: 'rs:ranged_cape', trimmed: 'rs:ranged_cape_t' },
    prayer: { untrimmed: 'rs:prayer_cape', trimmed: 'rs:prayer_cape_t' },
    magic: { untrimmed: 'rs:magic_cape', trimmed: 'rs:magic_cape_t' },
    runecrafting: { untrimmed: 'rs:runecrafting_cape', trimmed: 'rs:runecrafting_cape_t' },
    constitution: { untrimmed: 'rs:hitpoints_cape', trimmed: 'rs:hitpoints_cape_t' },
    agility: { untrimmed: 'rs:agility_cape', trimmed: 'rs:agility_cape_t' },
    herblore: { untrimmed: 'rs:herblore_cape', trimmed: 'rs:herblore_cape_t' },
    thieving: { untrimmed: 'rs:thieving_cape', trimmed: 'rs:thieving_cape_t' },
    crafting: { untrimmed: 'rs:crafting_cape', trimmed: 'rs:crafting_cape_t' },
    fletching: { untrimmed: 'rs:fletching_cape', trimmed: 'rs:fletching_cape_t' },
    slayer: { untrimmed: 'rs:slayer_cape', trimmed: 'rs:slayer_cape_t' },
    construction: { untrimmed: 'rs:construction_cape', trimmed: 'rs:construction_cape_t' },
    mining: { untrimmed: 'rs:mining_cape', trimmed: 'rs:mining_cape_t' },
    smithing: { untrimmed: 'rs:smithing_cape', trimmed: 'rs:smithing_cape_t' },
    fishing: { untrimmed: 'rs:fishing_cape', trimmed: 'rs:fishing_cape_t' },
    cooking: { untrimmed: 'rs:cooking_cape', trimmed: 'rs:cooking_cape_t' },
    firemaking: { untrimmed: 'rs:firemaking_cape', trimmed: 'rs:firemaking_cape_t' },
    woodcutting: { untrimmed: 'rs:woodcutting_cape', trimmed: 'rs:woodcutting_cape_t' },
    farming: { untrimmed: 'rs:farming_cape', trimmed: 'rs:farming_cape_t' },
    questpoint: { untrimmed: 'rs:quest_cape' },
};
