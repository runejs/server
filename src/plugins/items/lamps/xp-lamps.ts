import { readFileSync } from 'fs';
import { dataPath } from '@engine/config/data-dir';
import type { Player } from '@engine/world/actor/player/player';
import { Skill, type SkillName, skillDetails } from '@engine/world/actor/skills';

/**
 * The game's experience lamps, as data (`data/config/xp-lamps.json`): rubbed, each asks which skill and gives it
 * experience, and is used up. What a lamp gives, the level a skill needs, the skills that wait for a quest and the
 * words said are the lamp's own entry; each entry names its source.
 */
export interface XpLamp {
    source: string;
    /** 10 x the skill's level (the genie's lamp), or a fixed amount (the quests' antique lamps). */
    experience: { perLevel: number } | { fixed: number };
    /** The unboosted level a skill needs before the lamp can advance it. */
    minimumLevel?: number;
    /** Said when a skill below `minimumLevel` is picked; `{level}` is the minimum. */
    tooLow?: string;
    /** Skills that wait for a quest, and what a pick says until it is done. */
    questGates?: Partial<Record<SkillName, { quest: string; refused: string }>>;
    /** Lines shown once the experience is given; `{experience}` and `{skill}` are filled in. */
    granted: string[];
    /** The sound played as it is given. */
    sound?: number;
}

export const loadXpLamps = (): Record<string, XpLamp> => JSON.parse(readFileSync(dataPath('config', 'xp-lamps.json'), 'utf8'));

/** The skill's name as the server writes it in its level-up messages ("Runecrafting"), so both say the same. */
export const skillTitle = (skill: SkillName): string => skillDetails[Skill[skill.toUpperCase() as keyof typeof Skill]].name;

/** The experience a lamp gives a skill at an unboosted level. */
export const lampExperience = (lamp: XpLamp, level: number): number =>
    'fixed' in lamp.experience ? lamp.experience.fixed : lamp.experience.perLevel * level;

/**
 * Why a lamp may not advance a skill, or null when it may: a quest the skill waits for, or a level below the lamp's
 * minimum. `questDone` says whether a quest is complete, and is only asked about quests this server has built.
 */
export const lampRefusal = (
    lamp: XpLamp,
    skill: SkillName,
    level: number,
    questBuilt: (quest: string) => boolean,
    questDone: (quest: string) => boolean,
): string | null => {
    const gate = lamp.questGates?.[skill];
    if (gate && questBuilt(gate.quest) && !questDone(gate.quest)) {
        return gate.refused;
    }
    if (lamp.minimumLevel !== undefined && level < lamp.minimumLevel) {
        return (lamp.tooLow ?? '').replace('{level}', String(lamp.minimumLevel));
    }
    return null;
};

/** The lines a lamp shows once it has given a skill its experience. */
export const lampGrantedLines = (lamp: XpLamp, skill: SkillName, experience: number): string[] =>
    lamp.granted.map(line => line.replace('{experience}', String(experience)).replace('{skill}', skillTitle(skill)));

/** Whether the player has finished a quest, without starting a record of it as `getQuest` would. */
export const questDone = (player: Player, quest: string): boolean => player.quests.some(entry => entry.questId === quest && entry.complete);
