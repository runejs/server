import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';

/**
 * What the TzHaar call an outsider: JalYt, and the caste they would be of by what they do best. Told by the masters of the cave and
 * the pit (the OSRS wiki's transcripts): the Ket are "tough and strong", the Mej users "of mystic powers", the Xil "agile and
 * quick", and the Hur "skilled at making things".
 *
 * UNVERIFIED (TZ-5): which levels it goes by, and how a tie falls. Recorded are three users of magic, one of them with 99 in Ranged as
 * well. Recordings of others with their levels would settle it.
 */
export type Caste = 'JalYt-Ket' | 'JalYt-Mej' | 'JalYt-Xil' | 'JalYt-Hur';

const SKILLS: [Caste, Skill[]][] = [
    ['JalYt-Mej', [Skill.MAGIC]],
    ['JalYt-Xil', [Skill.RANGED]],
    ['JalYt-Ket', [Skill.ATTACK, Skill.STRENGTH, Skill.DEFENCE]],
    ['JalYt-Hur', [Skill.CRAFTING, Skill.SMITHING]],
];

export const CASTE_WORDS: Record<Caste, string> = {
    'JalYt-Ket': 'you tough and strong no?',
    'JalYt-Mej': 'you user of mystic powers no?',
    'JalYt-Xil': 'you agile and quick no?',
    'JalYt-Hur': 'you skilled at making things no?',
};

export const casteOf = (player: Player): Caste => {
    const best = (skills: Skill[]): number =>
        Math.max(...skills.map(skill => player.skills.getLevelForExp(player.skills.values[skill].exp)));
    return SKILLS.reduce((highest, next) => (best(next[1]) > best(highest[1]) ? next : highest))[0];
};

/** "JalYt-Mej-Bob", as they greet and proclaim one. */
export const casteName = (player: Player): string => `${casteOf(player)}-${player.displayName}`;
