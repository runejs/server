import type { WeaponAnimations } from '@engine/config/item-config';

/**
 * The animations the appearance block sends for a player at rest and on the move, in the block's order: stand,
 * turn on the spot, walk, turn about, turn right, turn left, run. These are the human defaults (2004scape's
 * `human_ready`, `human_turnonspot`, `human_walk_f/b/l/r`, `human_running`).
 */
export const DEFAULT_STANCE: readonly number[] = [808, 823, 819, 820, 821, 822, 824];

/**
 * The stance a wielded weapon gives: its own stand, walk and run where its config names them, as 2004scape's
 * `bas_readyanim` and friends take them from the weapon (a staff's or spear's `human_staffready`), the human
 * defaults otherwise.
 */
export const stanceAnimations = (weapon: WeaponAnimations | undefined): number[] => {
    const stance = [...DEFAULT_STANCE];
    if (weapon?.stand !== undefined) {
        stance[0] = weapon.stand;
    }
    if (weapon?.walk !== undefined) {
        stance[2] = weapon.walk;
    }
    if (weapon?.run !== undefined) {
        stance[6] = weapon.run;
    }
    return stance;
};

/**
 * A stance a script puts on for a while (2004Scape's `bas_set`): its ready animation at rest and one gait for every
 * direction and for running, as `~set_readywalk_bas` and `~set_readywalkturn_bas` set them for a log balance or a
 * sidestep along a ledge. The turn on the spot is the gait unless given.
 */
export const scriptedStance = (ready: number, walk: number, turn: number = walk): number[] => [ready, turn, walk, walk, walk, walk, walk];
