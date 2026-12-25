import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';

/**
 * What each kind of bones is ground to. The 435 cache has a pot of bonemeal for every kind of 2006, which Jagex names by their
 * bones (gamevals: pot_bonemeal_bat, pot_bonemeal_big and on).
 */
export const BONEMEAL_OF: Record<string, string> = {
    'rs:bones': 'rs:bonemeal',
    'rs:bones:2530': 'rs:bonemeal',
    'rs:bones_bat': 'rs:bonemeal:4256',
    'rs:bones_big': 'rs:bonemeal:4257',
    'rs:bones_burnt': 'rs:bonemeal:4258',
    'rs:burnt_jogre_bones': 'rs:bonemeal:4259',
    'rs:bones_babydragon': 'rs:bonemeal:4260',
    'rs:bones_dragon': 'rs:bonemeal:4261',
    'rs:bones_wolf': 'rs:bonemeal:4262',
    'rs:bones_monkey_small_ninja': 'rs:bonemeal:4263',
    'rs:bones_monkey_medium_ninja': 'rs:bonemeal:4264',
    'rs:bones_monkey_gorilla': 'rs:bonemeal:4265',
    'rs:bones_monkey_bearded_gorilla': 'rs:bonemeal:4266',
    'rs:bones_monkey_normal': 'rs:bonemeal:4267',
    'rs:bones_monkey_small_zombie': 'rs:bonemeal:4268',
    'rs:bones_monkey_large_zombie': 'rs:bonemeal:4269',
    'rs:bones_monkey_skeleton_gorilla': 'rs:bonemeal:4270',
    'rs:bones_jogre': 'rs:bonemeal:4271',
    'rs:bones_zogre': 'rs:bonemeal:4852',
    'rs:bones_fayrg': 'rs:bonemeal:4853',
    'rs:bones_raurg': 'rs:bonemeal:4854',
    'rs:bones_ourg': 'rs:bonemeal:4855',
    'rs:shaikahan_bones': 'rs:bonemeal:5615',
    'rs:bones_dagannoth': 'rs:bonemeal:6728',
    'rs:bones_wyvern': 'rs:bonemeal:6810',
};

export const BONES = Object.keys(BONEMEAL_OF);
export const BONEMEALS = [...new Set(Object.values(BONEMEAL_OF))];

/** The bones of a game id, by key; null for anything that does not go in the grinder. */
export const bonesOf = (itemId: number): string | null => BONES.find(bones => gameId(bones) === itemId) ?? null;

/** Bones as the grinder's lines have them: "dragon bones". */
export const boneName = (bones: string): string => (findItem(bones)?.name ?? 'bones').toLowerCase();

/** Four times what burying the bones gives (Jagex's manual, article 1710; tip.it's calculator of 22 October 2006). */
const TIMES_BURYING = 4;

/** The bones a pot of bonemeal is of, by key; undefined for anything else. */
export const bonesIn = (bonemeal: string): string | undefined => BONES.find(bones => BONEMEAL_OF[bones] === bonemeal);

export const worshipXp = (bonemeal: string): number => {
    const bones = bonesIn(bonemeal);
    return TIMES_BURYING * ((bones && findItem(bones)?.metadata?.prayerBuryXp) || 0);
};
