import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { isNpc } from '@engine/world/actor/util';
import { npcDetailsOf } from './core/npc-details';
import { pvpExperienceMultiplier } from './core/pvp';

/**
 * Experience per point of damage: four to the stance's skill, and a third of that to hitpoints.
 */
const STYLE_EXPERIENCE = 4;
const HITPOINTS_EXPERIENCE = 4 / 3;

/**
 * A player's hit trains the skill their stance favours: a controlled stance shares it three ways, and
 * longrange shares it between ranged and defence. A hit on another player earns a little more, and one on some NPCs less.
 */
const grant: combatHitActionHandler = ({ hit: landed, source, target }) => {
    const player = source as Player;
    if (landed.damage === 0) {
        return;
    }
    const share = isNpc(target) ? (npcDetailsOf(target)?.combat?.experienceShare ?? 1) : pvpExperienceMultiplier(target);
    const hit = { ...landed, damage: landed.damage * share };

    if (hit.combatType === 'magic') {
        // Two magic a point, or a third less with a point of defence when cast on a defensive style
        if (hit.stance === 'defensive') {
            player.skills.addExp(Skill.MAGIC, (STYLE_EXPERIENCE / 3) * hit.damage);
            player.skills.addExp(Skill.DEFENCE, (STYLE_EXPERIENCE / 4) * hit.damage);
        } else {
            player.skills.addExp(Skill.MAGIC, (STYLE_EXPERIENCE / 2) * hit.damage);
        }
        player.skills.addExp(Skill.HITPOINTS, HITPOINTS_EXPERIENCE * hit.damage);
        return;
    }

    switch (hit.stance) {
        case 'accurate':
            player.skills.addExp(hit.combatType === 'ranged' ? Skill.RANGED : Skill.ATTACK, STYLE_EXPERIENCE * hit.damage);
            break;
        case 'aggressive':
            player.skills.addExp(Skill.STRENGTH, STYLE_EXPERIENCE * hit.damage);
            break;
        case 'defensive':
            player.skills.addExp(Skill.DEFENCE, STYLE_EXPERIENCE * hit.damage);
            break;
        case 'controlled':
            for (const skill of [Skill.ATTACK, Skill.STRENGTH, Skill.DEFENCE]) {
                player.skills.addExp(skill, (STYLE_EXPERIENCE / 3) * hit.damage);
            }
            break;
        default:
            return;
    }
    player.skills.addExp(Skill.HITPOINTS, HITPOINTS_EXPERIENCE * hit.damage);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:combat_experience',
    hooks: [{ type: 'combat_hit', sources: 'player', handler: grant }],
};

export default plugin;
