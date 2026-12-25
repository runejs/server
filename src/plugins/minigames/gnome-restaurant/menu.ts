import { findItem } from '@engine/config/config-handler';
import { COCKTAILS } from '@plugins/skills/cooking/gnome/cocktails';
import { KINDS } from '@plugins/skills/cooking/gnome/dishes';
import type { Kind } from './customers';

/** What may be ordered: every dish and cocktail, with the bar's or the restaurant's own that will not do for it. */
export interface Ordered {
    dish: string;
    level: number;
    /** What making it gives, and delivering it gives again (the RuneScape wiki, Gnome Restaurant). */
    experience: number;
    /** Said of as "some", not "a". */
    some: boolean;
    premade: string;
}

const PREMADE: Record<string, string> = {
    'rs:toad_crunchies': 'rs:premade_t_d_crunch',
    'rs:spicy_crunchies': 'rs:premade_s_y_crunch',
    'rs:worm_crunchies': 'rs:premade_w_m_crun',
    'rs:chocchip_crunchies': 'rs:premade_ch_crunch',
    'rs:fruit_batta': 'rs:premade_fr_t_batta',
    'rs:toad_batta': 'rs:premade_t_d_batta',
    'rs:worm_batta': 'rs:premade_w_m_batta',
    'rs:vegetable_batta': 'rs:premade_veg_batta',
    'rs:cheese_plus_tom_batta': 'rs:premade_c_plus_t_batta',
    'rs:worm_hole': 'rs:premade_worm_hole',
    'rs:veg_ball': 'rs:premade_veg_ball',
    'rs:tangled_toad_s_legs': 'rs:premade_ttl',
    'rs:chocolate_bomb': 'rs:premade_choc_bomb',
    'rs:fruit_blast': 'rs:premade_fr_blast',
    'rs:pineapple_punch': 'rs:premade_p_punch',
    'rs:wizard_blizzard': 'rs:premade_wiz_blz_d',
    'rs:short_green_guy': 'rs:premade_sgg',
    'rs:drunk_dragon': 'rs:premade_dr_dragon',
    'rs:choc_saturday': 'rs:premade_choc_s_dy',
    'rs:blurberry_special': 'rs:premade_burb_sp',
};
const PLURAL = ['rs:toad_crunchies', 'rs:spicy_crunchies', 'rs:worm_crunchies', 'rs:chocchip_crunchies', 'rs:tangled_toad_s_legs'];

export const MENU: Ordered[] = [
    ...KINDS.flatMap(({ dishes }) => dishes.map(({ dish, level, experience }) => ({ dish, level, experience }))),
    ...COCKTAILS.map(({ drink, level, experience }) => ({ dish: drink, level, experience })),
].map(each => ({ ...each, some: PLURAL.includes(each.dish), premade: PREMADE[each.dish] }));

/** "The foods that you need to cook for the easy jobs are more straight forward than the hard ones": those the training is up to. */
const EASY_LEVEL = 29;
export const menuFor = (kind: Kind): Ordered[] => (kind === 'hard' ? MENU : MENU.filter(({ level }) => level <= EASY_LEVEL));

export const orderedOf = (dish: string): Ordered => MENU.find(each => each.dish === dish)!;

/** 'a vegetable batta', 'some spicy crunchies' (both on film, 14 July 2007). */
export const phraseOf = ({ dish, some }: Ordered): string => `${some ? 'some' : 'a'} ${findItem(dish)!.name.toLowerCase()}`;
