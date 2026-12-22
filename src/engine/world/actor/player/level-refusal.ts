import type { ItemRequirements } from '@engine/config/item-config';

type Levels = NonNullable<ItemRequirements['skills']>;

/** The order several skills of one level are named in: "an attack level and strength level of 70". */
const TOGETHER = ['attack', 'strength', 'defence', 'ranged', 'prayer', 'magic'];

const a = (word: string): string => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;
const capital = (skill: string): string => skill.charAt(0).toUpperCase() + skill.slice(1);
const listed = (parts: string[]): string => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]);

/**
 * What a player whose levels are too low for an item is told, all its levels named, met or not.
 *
 * The two lines are recorded in 11 OSRS recordings (r227 #75, #1718), as Lost City 377 has them: "You are not a high enough
 * level to use this item." and "You need to have a ranged level of 20."; several as "a ranged level of 70 and an agility
 * level of 50", and those of one level together (Lost City's levelrequire_attack_and_strength2). An item that needs a
 * Slayer level has one line of its own: "You need a Slayer level of 60 to use that item." (r227 #75); with a second skill
 * it is Lost City's, "a Attack" and all.
 *
 * UNVERIFIED (EQ-1): the skills' small letters, which newer recordings have as capitals; the Slayer line with a second
 * skill; three skills or more, joined by commas. A film of 2006 with such an item refused would settle each.
 */
export const levelRefusal = (levels: Levels): string[] => {
    const skills = Object.entries(levels) as [string, number][];
    if ('slayer' in levels) {
        const slayerFirst = skills.sort(([one], [other]) => Number(other === 'slayer') - Number(one === 'slayer'));
        return [`You need ${listed(slayerFirst.map(([skill, level]) => `a ${capital(skill)} level of ${level}`))} to use that item.`];
    }
    const alike = skills.length === 2 && skills[0][1] === skills[1][1];
    const [first, second] = skills.map(([skill]) => skill).sort((one, other) => TOGETHER.indexOf(one) - TOGETHER.indexOf(other));
    const needs = alike
        ? `${a(first)} level and ${second} level of ${skills[0][1]}`
        : listed(skills.map(([skill, level]) => `${a(skill)} level of ${level}`));
    return ['You are not a high enough level to use this item.', `You need to have ${needs}.`];
};
