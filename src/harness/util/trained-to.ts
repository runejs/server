import type { Actor } from '@engine/world/actor/actor';
import type { Skill, SkillName } from '@engine/world/actor/skills';

/**
 * Makes somebody of this level: the level and the experience of it. A level set alone is a drained or a boosted one, which goes back towards its own by a
 * point a minute, maybe between the setting and the click: a scene one below what something asks was then let through, or one just at it refused.
 */
export const trainedTo = ({ skills }: Actor, skill: Skill | SkillName, level: number): void => {
    skills.setExp(skill, skills.getExpForLevel(level));
    skills.setLevel(skill, level);
};
