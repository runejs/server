/**
 * How a monster fights, by the names Jagex gave its sequences and sounds, for the NPCs 2004scape has no kin of.
 *
 * The key is Jagex's own name for the NPC (Lost City 377's npc.pack: the 377's ids are the 435's), so a name shared by two
 * creatures cannot mix them up. The sequence names are OSRS's (cache 2327), which kept the 2006 ids; those a recording
 * shows on the same creature are marked so. A sequence plays only on the skeleton it was made for:
 * npc-sequence-skeletons checks each against the NPC's stand. By number where OSRS gave the name to something later.
 */
export interface Looks {
    of: RegExp;
    // Unset for one that never strikes as itself, as a shadow, which rises as a shade first
    attack?: string | number;
    // None where the skeleton has no block of its own
    defend?: string | number;
    death?: string | number;
    sounds?: { attack?: string; defend?: string; death?: string };
    // How far its blow reaches, where it is more than the tile beside it: a halberd's two
    reach?: number;
}

const named = (stem: string) => ({ attack: `${stem}_attack`, defend: `${stem}_defend`, death: `${stem}_death` });
const heard = (stem: string) => ({ attack: `${stem}_attack`, defend: `${stem}_hit`, death: `${stem}_death` });

export const LOOKS: readonly Looks[] = [
    { of: /^(horror_dag|dungeon_dagganoth_mainroom)/, ...named('horror_dagannoth'), sounds: heard('dagganoth') },
    { of: /^jb_baby_dagganoth$/, ...named('slayer_lizard'), sounds: heard('dagganoth_critter') },
    { of: /^mourning_shadow_beast$/, ...named('shadow'), sounds: heard('shadow_beast') },
    // The sounds recorded on OSRS's newer mummies
    {
        of: /^(deserttreasure|ics_little)_mummy_/,
        ...named('deserttreasure_mummy'),
        defend: 'deserttreasure_mummy_block',
        sounds: heard('mummy'),
    },
    { of: /^mm_zombie_monkey_/, attack: 'm_zombie_attack', death: 'm_monkey_death', sounds: heard('zombie_monkey') },
    { of: /^mm_religious_(trapdoor_)?guard$/, ...named('m_gorilla'), defend: 'm_gorilla_block', sounds: heard('gorilla') },
    {
        of: /^(regicide_rabbit|regicide_bunny|viking_bunny|misc_rabbit)/,
        ...named('rabbit'),
        defend: 'rabbit_block',
        sounds: heard('rabbit'),
    },
    { of: /^small_bat$/, ...named('bat_rework'), death: 'bat_rework_death_small', sounds: heard('bat') },
    { of: /^elemental_fire$/, ...named('elemental_fire'), sounds: heard('fire_elemental') },
    { of: /^elemental_air$/, ...named('elemental_air'), sounds: heard('air_elemental') },
    { of: /^elemental_water$/, ...named('elemental_water'), sounds: heard('water_elemental') },
    { of: /^elemental_earth$/, ...named('earth_elemental_rework'), sounds: heard('earth_elemental') },
    { of: /^zogre_/, ...named('ogre'), defend: 'ogre_block', sounds: heard('zogre') },
    { of: /^mm_jungle_bird_/, ...named('bird'), defend: 'bird_block', sounds: heard('bird') },
    { of: /^ics_little_croc$/, ...named('croc'), defend: 'croc_parry', sounds: heard('crocodile') },
    { of: /^ics_little_locust$/, ...named('locust'), defend: 'locust_parry', sounds: heard('locust') },
    {
        of: /^vampire_leech$/,
        attack: 'leechattack',
        defend: 'leechblock',
        death: 'leechdeath',
        sounds: { attack: 'leech_suck', defend: 'leech_hit', death: 'leech_death' },
    },
    // Recorded: a human's blows with its own sounds
    { of: /^ghoul$/, attack: 'human_unarmedpunch', defend: 'human_unarmed_def', death: 'human_death', sounds: heard('ghoul') },
    { of: /^macro_pheasant_/, ...named('pheasent'), sounds: heard('pheasant') },
    { of: /^(giant|medium)_frog$/, ...named('giant_frog'), defend: 'giant_frog_block', sounds: heard('giant_toad') },
    // Recorded, by the weapon each carries: tzhaar_xil4 the fork, xil5 the many blades, ket5 and ket7 the many clubs
    {
        of: /^tzhaar_xil4$/,
        attack: 'thzaar_armed_attack',
        defend: 'thzaar_parry',
        death: 'thzaar_death',
        sounds: { ...heard('tzhaar_xil'), attack: 'tzhaar_xil_attack_fork' },
    },
    {
        of: /^tzhaar_xil5$/,
        attack: 'thzaar_armed_attack',
        defend: 'thzaar_parry',
        death: 'thzaar_death',
        sounds: { ...heard('tzhaar_xil'), attack: 'tzhaar_xil_attack_multiblade' },
    },
    {
        of: /^tzhaar_ket[57]$/,
        attack: 'thzaar_armed_attack',
        defend: 'thzaar_parry',
        death: 'thzaar_death',
        sounds: { ...heard('tzhaar_ket'), attack: 'tzhaar_ket_attack_multiclub' },
    },
    // Lost City 377's sound for it; the recordings have its blow but not the sound
    {
        of: /^tzhaar_ket6$/,
        attack: 'thzaar_armed_attack',
        defend: 'thzaar_parry',
        death: 'thzaar_death',
        sounds: { ...heard('tzhaar_ket'), attack: 'tzhaar_ket_attack_club' },
    },
    { of: /^tzhaar_hur\d$/, attack: 'thzaar_unarmed_attack', defend: 'thzaar_parry', death: 'thzaar_death', sounds: heard('tzhaar_hur') },
    // Lost City 377 gives the generals and the camp's guards the champion's sounds, the others a troll's
    {
        of: /^(troll_general|death_troll_commander|death_troll_guard)/,
        ...named('troll'),
        defend: 'troll_block',
        sounds: heard('troll_champion'),
    },
    {
        of: /^(death_troll_melee|troll_spectator|troll_champion$|troll_prison_guard|troll(romance|rescue)_icetroll)/,
        ...named('troll'),
        defend: 'troll_block',
        sounds: heard('troll'),
    },
    { of: /^regicide_darkbear$|^soulbane_bear$/, ...named('bear_rework'), sounds: heard('bear') },
    { of: /^(regicide_darkbear_cub|brownbear_cub)/, ...named('bear_rework_cub'), sounds: heard('bear') },
    { of: /^(barrows_giantrat|soulbane_rat)$/, ...named('giant_rat_update'), sounds: heard('rat') },
    { of: /^fenk_experiment_1$/, ...named('homolupus'), sounds: heard('half_werewolf') },
    { of: /^fenk_experiment_2$/, ...named('waa_homo_arachnus') },
    { of: /^fenk_experiment_3$/, ...named('waa_ovinocanus') },
    { of: /^cave_goblin(\d|_miner.*)?$/, ...named('cave_goblin'), sounds: heard('cave_goblin') },
    {
        of: /^cave_goblin_guard\d$/,
        attack: 'cave_goblin_bone_spear_attack',
        defend: 'cave_goblin_bone_spear_block',
        death: 'cave_goblin_death',
        sounds: heard('cave_goblin'),
    },
    // Recorded: it strikes with a pincer and dies by hiding in its shell
    {
        of: /^giant_rockcrab_deeper$/,
        attack: 'horror_crab_pincer_attack',
        defend: 'horror_crab_defend',
        death: 'horror_crab_hide',
        sounds: heard('rock_crab'),
    },
    { of: /^fairy_tanglefoot_sml/, ...named('tanglefoot'), defend: 'tanglefoot_block', sounds: heard('tanglewood_small') },
    { of: /^hundred_pirate_giant_crab/, ...named('crab'), defend: 'crab_block', sounds: heard('small_crab') },
    { of: /^hundred_pirate_giant_mudskipper/, ...named('mudskipper'), defend: 'mudskipper_block', sounds: heard('mudskipper') },
    { of: /^hundred_ilm_snake$/, ...named('royal_sea_snake'), sounds: heard('snake') },
    { of: /^soulbane_fear_beast$/, attack: 'fear_attack', defend: 'fear_parry', death: 'fear_death' },
    // Its blow by hand is the movement Jagex calls its shot: recorded, 8 of 8 (cap3226)
    { of: /^soulbane_conf_beast$/, attack: 'confrange', defend: 'confparry', death: 'confdeath' },
    { of: /^soulbane_less_beast3$/, attack: 'lessattack', defend: 'lessparry', death: 'lessdeath', sounds: heard('hopeless') },
    { of: /^rag_vulture$/, ...named('vulture_ground'), defend: 'vulture_ground_block', sounds: heard('vulture') },
    { of: /^battle_tortoise$/, ...named('battle_tortoise'), sounds: heard('gnome_tortoise') },
    { of: /^tbwt_beast$/, ...named('lion'), defend: 'lion_block' },
    // Recorded, as people and as the werewolves they turn into (canifis-werewolves.plugin.ts)
    {
        of: /^canafis_(man|woman)\d$/,
        attack: 'human_unarmedpunch',
        defend: 'human_unarmed_def',
        death: 'human_death',
        sounds: heard('half_werewolf'),
    },
    { of: /^canafis_werewolf_/, ...named('werewolf'), defend: 'werewolf_block', sounds: heard('wolf') },
    // Recorded; a shadow turns into its shade to fight (shades.plugin.ts), and has none of the shade's sequences on its own model
    { of: /^shadeshadow_level\d$/, sounds: heard('shade') },
    { of: /^shade_level\d$/, ...named('shade'), defend: 'shade_block', death: 'shade_sink', sounds: heard('shade') },
    // Recorded, bare-handed; Ragnvald is the same man by his models
    {
        of: /^(viking_man4|misc_man_7)$/,
        attack: 'human_unarmedpunch',
        defend: 'human_unarmedblock',
        death: 'human_death',
        sounds: { attack: 'unarmed_punch', defend: 'human_hit', death: 'human_death' },
    },
    // By their weapons as the client draws them: the elves' and the hideout's Mourners' polearm, and the Tyras guards' halberd,
    // swept as the recorded 13 were (cap2972), from two tiles (the OSRS wiki; tip.it, October 2006), and the staves of Nardah's guards
    {
        of: /^(regicide_darkelf2|mourning_guard_melee2?|mourner_hideout_guard)$/,
        attack: 'human_spear_spike',
        defend: 'human_spear_block',
        death: 'human_death',
        sounds: { attack: 'crystal_polearm', defend: 'elf_hit', death: 'elf_death' },
        reach: 2,
    },
    {
        of: /^regicide_tyras_(camp_)?guard$/,
        attack: 'human_scythe_sweep',
        defend: 'human_spear_block',
        death: 'human_death',
        sounds: { attack: 'scythe_slash', defend: 'blade2', death: 'human_death' },
        reach: 2,
    },
    {
        of: /^elid_mayor_guard_\d$/,
        attack: 'human_staff_spike',
        defend: 'human_staff_block',
        death: 'human_death',
        sounds: { attack: 'staff_stab', defend: 'human_hit', death: 'human_death' },
    },
    // Their shots are npc-combat-osrs.ts's
    {
        of: /^(regicide_darkelf|mourning_guard_range2?)$/,
        attack: 'human_bow',
        defend: 'human_unarmedblock',
        death: 'human_death',
        sounds: { attack: 'crystal_bow2', defend: 'elf_hit', death: 'elf_death' },
    },
    {
        of: /^death_archer/,
        attack: 'human_bow',
        defend: 'human_unarmedblock',
        death: 'human_death',
        sounds: { attack: 'arrowlaunch2', defend: 'human_hit', death: 'human_death' },
    },
    {
        of: /^mm_(monkey|ravine|posted)_archer$/,
        attack: 'm_monkey_attack_bow',
        defend: 'm_monkey_block_bow',
        death: 'm_monkey_death',
        sounds: { attack: 'arrowlaunch2', defend: 'monkey_hit', death: 'monkey_death' },
    },
    {
        of: /^mm_padulah$/,
        attack: 'm_monkey_attack_scimitar',
        defend: 'm_monkey_block_scimitar',
        death: 'm_monkey_death',
        sounds: heard('monkey'),
    },
    // Recorded, bare-handed though the wiki has it cast as well: 14 attacks, not one spell
    {
        of: /^priestperilevilmonk3$/,
        attack: 'human_unarmedpunch',
        defend: 'human_unarmed_def',
        death: 'human_death',
        sounds: { attack: 'unarmed_punch', defend: 'human_hit', death: 'human_death' },
    },
    // Recorded sounds; OSRS has since made them their own blows, where the 435 has a person's
    {
        of: /^deal_zombie_pirates_/,
        attack: 'human_unarmedpunch',
        defend: 'human_unarmed_def',
        death: 'human_death',
        sounds: heard('zombie_pirate'),
    },
    {
        of: /^barrows_skeleton_(un)?armed$/,
        attack: 'human_unarmedpunch',
        defend: 'human_unarmedblock',
        death: 'human_death',
        sounds: { attack: 'skeleton_attack', defend: 'skelly_hit', death: 'skeleton_death' },
    },
    {
        of: /^swan_skeleton_training$/,
        attack: 'human_caststrike',
        defend: 'human_unarmed_def',
        death: 'human_death',
        sounds: { defend: 'skelly_hit', death: 'skeleton_death' },
    },
    {
        of: /^roving_mossgiant$/,
        ...named('giant_update_moss'),
        sounds: { attack: 'moss_giant_attack', defend: 'giant_hit', death: 'giant_death' },
    },
    // Our cache's own three, by their frames (research's SLAYER-FAMILIES.md): OSRS remade it at the same numbers
    { of: /^mourning_dark_beast$/, attack: 2733, defend: 2730, death: 2732, sounds: heard('dark_beast') },
    // UNVERIFIED (CB-21): its blow. The five sequences on its skeleton are its stand, walk, swelling, swollen stand and death;
    // the swelling is the only one a blow could be. A video of 2006-07 would settle it
    { of: /^ics_little_plague_frog$/, attack: 'chompy_toad_inflate', death: 'chompy_toad_death', sounds: heard('toad') },
    // The models our other scorpions, spiders and snakes fight with
    { of: /^mm_jungle_scorpion$/, attack: 246, defend: 247, death: 248, sounds: heard('insect') },
    { of: /^mm_jungle_spider$/, attack: 143, defend: 144, death: 146, sounds: heard('insect') },
    { of: /^barrows_spider$/, ...named('spider'), defend: 'spider_block', sounds: heard('insect') },
    { of: /^(mm_jungle|feud_desert)_snake$/, ...named('snake'), defend: 'snake_block', sounds: heard('snake') },
    { of: /^priestperilguarddog$/, ...named('dm'), defend: 'dm_block' },
    // Recorded, its claw and the sound of it; its block and death are recorded on the ancient vampires of its model
    { of: /^vampire_juve$/, attack: 'vamp_claw', defend: 'human_unarmedblock', death: 'human_death', sounds: heard('vampire') },
    // Their shots and spells are npc-combat-osrs.ts's
    { of: /^mmsnail(round|point)_(red\+black|blue)$/, ...named('snail'), sounds: { defend: 'snail_hit', death: 'snail_death' } },
    { of: /^dungeon_dagganoth_magic_monster/, ...named('wallasalki'), sounds: { defend: 'wallasalki_hit', death: 'wallasalki_death' } },
    {
        of: /^tzhaar_xil[36]$/,
        attack: 'thzaar_ring_attack',
        defend: 'thzaar_parry',
        death: 'thzaar_death',
        sounds: { ...heard('tzhaar_xil'), attack: 'tzhaar_xil_attack_ring' },
    },
    {
        of: /^tzhaar_mej\d$/,
        attack: 'thzaar_magic_attack',
        defend: 'thzaar_staff_parry',
        death: 'thzaar_staff_death',
        sounds: heard('tzhaar_mej'),
    },
    { of: /^(ahoy_undead|fairy)_cow$/, ...named('cow'), defend: 'cow_block', sounds: heard('cow') },
];
