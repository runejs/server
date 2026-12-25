import type { ItemRequirements } from '@engine/config/item-config';

type Levels = NonNullable<ItemRequirements['skills']>;

const TOO_LOW = 'You are not a high enough level to use this item.';

/** The order an item's levels are named in; a skill not here comes after, as its file has it. */
const ORDER = ['magic', 'attack', 'strength', 'ranged', 'prayer', 'defence'];
/** The order in the lines that give one level for two skills. */
const JOINED_ORDER = ['attack', 'strength', 'defence', 'ranged', 'magic'];

/** Barrows' axe, hammers, staff, and the two sets that need a second skill: "a defence level and magic level of 70". */
const JOINED = /^rs:(dharoks_axe|torags_hammer|ahrims_|karils_(coif|top|leather|skirt))/;
/** "a defence and ranged level of 30". */
const JOINED_SHORT = /^rs:snakeskin_/;

/** Armour, and Karil's crossbow, whose Ranged is in small letters; every other item that needs Ranged alone has a capital. */
const SMALL_RANGED = /^rs:(studded_|((green|blue|red|black)_)?d_hide_|ranger_boots|robin_hood_hat|karils_)/;
const CAPITALS = /^rs:(abyssal_whip|dragon_(spear|med_helm|chainbody|platelegs|plateskirt)|enchanted_(hat|top|robe))/;

const a = (word: string): string => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;
const capital = (skill: string): string => skill.charAt(0).toUpperCase() + skill.slice(1);
const listed = (parts: string[]): string =>
    parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
const inOrder = (skills: string[], order: string[]): string[] => {
    const place = (skill: string) => (order.includes(skill) ? order.indexOf(skill) : order.length);
    return [...skills].sort((one, other) => place(one) - place(other));
};

const hasCapitals = (key: string, skills: string[]): boolean =>
    CAPITALS.test(key) ||
    (skills.length === 1 && (skills[0] === 'magic' || skills[0] === 'prayer' || (skills[0] === 'ranged' && !SMALL_RANGED.test(key)))) ||
    (skills.length === 2 && skills.includes('magic') && skills.includes('attack'));

/**
 * What a player whose levels are too low for an item is told: every level it needs above 1, met or not.
 *
 * The lines are Lost City 377's, which has them item by item (`levelrequire`): which skill comes first, whether equal levels
 * are joined, and which skills have a capital follow no rule. The OSRS recordings that show one of its items agree (r227 #75:
 * studded chaps and body; #1718), and add the crystal bow's "a ranged level of 70 and an agility level of 50" (r237 #1149).
 * An item that needs a Slayer level has one line of its own, "a Attack" and all (r227 #75; Lost City).
 *
 * UNVERIFIED (EQ-1): the form for the items of 2005 and 2006 that neither has, which get that of the items like them; three
 * skills or more, joined by commas. A film of 2006 with such an item refused would settle each.
 */
export const levelRefusal = (key: string, levels: Levels): string[] => {
    const skills = inOrder(
        Object.keys(levels).filter(skill => levels[skill] > 1),
        ORDER,
    );
    if (skills.includes('slayer')) {
        const needs = inOrder(skills, ['slayer']).map(skill => `a ${capital(skill)} level of ${levels[skill]}`);
        return [`You need ${listed(needs)} to use that item.`];
    }
    if (key === 'rs:granite_maul') {
        return [TOO_LOW, `You need to have Attack and Strength levels of ${levels.attack}.`];
    }
    if (skills.length === 2 && (JOINED.test(key) || JOINED_SHORT.test(key))) {
        const [first, second] = inOrder(skills, JOINED_ORDER);
        return [TOO_LOW, `You need to have ${a(first)}${JOINED_SHORT.test(key) ? '' : ' level'} and ${second} level of ${levels[first]}.`];
    }
    const named = hasCapitals(key, skills) ? capital : (skill: string) => skill;
    return [TOO_LOW, `You need to have ${listed(skills.map(skill => `${a(named(skill))} level of ${levels[skill]}`))}.`];
};
