/**
 * What a hunter of chompies is called by the notches on the bow, and the hat that goes with it: Lost City 377's ogre_bow.rs2 and rantz.rs2, whose numbers
 * are Jagex's own (article 2554, Chompy and Jubbly Hunting). The hats are named and numbered as Rantz shows them.
 */
interface Rank {
    kills: number;
    called: string;
}
export interface Hat extends Rank {
    item: string;
    /** Its feathers: how many, and which. */
    feathers: string;
}

const BEFORE_ANY_HAT: Rank[] = [
    { kills: 0, called: 'Ogre Novice' },
    { kills: 5, called: 'Beginner' },
    { kills: 15, called: 'Ogre Learner' },
    { kills: 20, called: 'Learner' },
];

const FIRST_HAT = 2978;
const hat = (nth: number, kills: number, called: string, feathers: string): Hat => ({
    kills,
    called,
    feathers,
    item: nth === 0 ? 'rs:chompy_bird_hat' : `rs:chompy_bird_hat:${FIRST_HAT + nth}`,
});
/** The feathers' words are written small and large as the game has them. */
export const HATS: Hat[] = [
    hat(0, 30, 'Ogre Bowman', '1 Feather Plain'),
    hat(1, 40, 'Bowman', '1 Feather green'),
    hat(2, 50, 'Ogre Yeoman', '1 Feather Red'),
    hat(3, 70, 'Yeoman', '1 Feather Black'),
    hat(4, 95, 'Ogre Marksman', '1 Feather Rune'),
    hat(5, 125, 'Marksman', '1 Feather Gold'),
    hat(6, 170, 'Ogre Woodsman', '3 Feather plain'),
    hat(7, 225, 'Woodsman', '3 Feather Green'),
    hat(8, 300, 'Ogre Forester', '3 Feather Red'),
    hat(9, 400, 'Forester', '3 Feather black'),
    hat(10, 550, 'Ogre Bowmaster', '3 Feather Rune'),
    hat(11, 700, 'Bowmaster', '3 Feather Gold'),
    hat(12, 1_000, 'Ogre Expert', '5 Feather Plain'),
    hat(13, 1_300, 'Expert', '5 Feather Green'),
    hat(14, 1_700, 'Ogre Dragon Archer', '5 Feather Red'),
    hat(15, 2_250, 'Dragon Archer', '5 Feather black'),
    hat(16, 3_000, 'Expert Ogre Dragon Archer', '5 Feather rune'),
    hat(17, 4_000, 'Expert Dragon Archer', '5 Feather Gold'),
];

/** The highest there is, and paid for. */
export const HIGHEST = HATS[HATS.length - 1];

export const rankOf = (kills: number): string => [...BEFORE_ANY_HAT, ...HATS].filter(rank => kills >= rank.kills).at(-1)!.called;
export const hatsFor = (kills: number): Hat[] => HATS.filter(each => kills >= each.kills);
