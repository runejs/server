import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Skill } from '@engine/world/actor/skills';
import { attackAnimationFor, selectedStyle } from '@plugins/combat/core/attack-styles';
import { swingSoundOf } from '@plugins/combat/core/sounds';

/**
 * The training dummies: a swing of the player's own, and five Attack experience the tick after, up to level 7 (Lost City
 * 377's `attack_dummy.rs2`; its lines and rhythm recorded, OSRS cap1098 t2825-2868).
 */
const DUMMY = 'rs:object/823';
const LEVEL_LEARNED_OUT = 8;
const EXPERIENCE = 5;

export const hitDummy: objectInteractionActionHandler = async ({ player }) => {
    const { style } = selectedStyle(player);
    if (style.attackType === 'ranged') {
        player.sendMessage("You can't use ranged attacks on the dummy.");
        return;
    }
    player.playAnimation(attackAnimationFor(player, style));
    const sound = swingSoundOf(player, style);
    if (sound !== undefined) {
        player.playSound(sound);
    }
    player.sendMessage('You hit the dummy.');
    await player.delayManager.applyDelay(1);
    if (player.skills.getLevel(Skill.ATTACK, true) < LEVEL_LEARNED_OUT) {
        player.skills.addExp(Skill.ATTACK, EXPERIENCE);
    } else {
        player.sendMessage('There is nothing more you can learn from hitting a dummy.');
    }
    await player.delayManager.applyDelay(1);
};

export default {
    pluginId: 'rs:training_dummies',
    hooks: [{ type: 'object_interaction', objectIds: [DUMMY], options: ['attack'], walkTo: true, handler: hitDummy }],
} as ContentPlugin;
