import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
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

/** Swings at it with what the player has in hand, and says so; not with a bow. */
const swings = (player: Player): boolean => {
    const { style } = selectedStyle(player);
    if (style.attackType === 'ranged') {
        player.sendMessage("You can't use ranged attacks on the dummy.");
        return false;
    }
    player.playAnimation(attackAnimationFor(player, style));
    const sound = swingSoundOf(player, style);
    if (sound !== undefined) {
        player.playSound(sound);
    }
    player.sendMessage('You hit the dummy.');
    return true;
};

export const hitDummy: objectInteractionActionHandler = async ({ player }) => {
    if (!swings(player)) {
        return;
    }
    await player.delayManager.applyDelay(1);
    if (player.skills.getLevel(Skill.ATTACK, true) < LEVEL_LEARNED_OUT) {
        player.skills.addExp(Skill.ATTACK, EXPERIENCE);
    } else {
        player.sendMessage('There is nothing more you can learn from hitting a dummy.');
    }
    await player.delayManager.applyDelay(1);
};

/**
 * Those of King Lathas' training camp (biohazarddummy): six hits in all teach fifty Attack experience each, whatever the player's level (Lost
 * City 377's combat_training_camp.rs2; the OSRS wiki's Biohazard has the six and the fifty too).
 */
const CAMP_DUMMY = 'rs:object/2038';
const CAMP_HITS = 6;
const CAMP_EXPERIENCE = 50;
const HITS_LEARNT = 'campDummyHits';
export const hitCampDummy: objectInteractionActionHandler = async ({ player }) => {
    const learnt = Number(player.savedMetadata[HITS_LEARNT] ?? 0);
    if (learnt >= CAMP_HITS) {
        player.sendMessage("There's no more to learn from hitting this dummy.");
        return;
    }
    if (!swings(player)) {
        return;
    }
    player.savedMetadata[HITS_LEARNT] = learnt + 1;
    player.skills.addExp(Skill.ATTACK, CAMP_EXPERIENCE);
    await player.delayManager.applyDelay(4);
};

export default {
    pluginId: 'rs:training_dummies',
    hooks: [
        { type: 'object_interaction', objectIds: [DUMMY], options: ['attack'], walkTo: true, handler: hitDummy },
        { type: 'object_interaction', objectIds: [CAMP_DUMMY], options: ['hit'], walkTo: true, handler: hitCampDummy },
    ],
} as ContentPlugin;
