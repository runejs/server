import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The cup of tea on show at Ye olde Tea Shoppe: whoever reaches for it, by hand or with Telekinetic Grab, hears the Tea
 * Seller, wherever he is (Lost City 377's tea_seller.rs2 and telegrab.rs2). Whether the item is that cup.
 */
export const displayTeaGuarded = (player: Player, itemId: number): boolean => {
    if (itemId !== gameId('rs:cup_of_tea')) {
        return false;
    }
    void dialogue(
        [player, { npc: 'rs:tea_seller', key: 'seller' }],
        [seller => [Mood.angry, `Hey! Put that back! Those are for display only!`]],
    );
    return true;
};
