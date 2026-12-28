import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { dealDamage } from '@plugins/combat/core/hits';
import { Mood } from '@plugins/quests/mesanim';

/** What becomes of who eats an ogre's rock cake: quest_itwatchtower.rs2. */
const HURTS = 4;
export const bitesRockCake = async ({ player, itemSlot }: ItemInteractionAction): Promise<void> => {
    player.sendMessage('You feel strangely heavier...');
    player.inventory.remove(itemSlot);
    await dialogue([player], [player => [Mood.shock, `Ow! I nearly broke a tooth!`]]);
    // On the script's ordinary queue, which waits for the box to be gone, however it goes
    if (player.inWorld) {
        dealDamage(player, { damage: HURTS, atOnce: true });
    }
};
