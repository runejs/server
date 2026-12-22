import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';

/** The island teaches a skill to level 3 and no further (RuneHQ's guide of 2005; Lost City 377's tutorial_give_xp). */
const TAUGHT_LEVEL = 3;

export const tutorialExp = (player: Player, skill: SkillName, exp: number): void => {
    if (player.skills[skill].levelForExp < TAUGHT_LEVEL) {
        player.skills.addExp(skill, exp);
    }
};
