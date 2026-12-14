import type { ItemDetails } from '@engine/config/item-config';
import { Player } from './player';

/**
 * `canEquipItem` against a player who has finished one quest and not another, with every skill high enough.
 */
const player = {
    skills: { hasLevel: () => true },
    hasQuestRequirement: (questId: string) => questId === 'rs:lost_city',
};

const gatedOn = (questId: string): ItemDetails =>
    ({ equipmentData: { requirements: { quests: { [questId]: 'complete' } } } }) as unknown as ItemDetails;

describe('equipping an item gated on a quest', () => {
    it('is allowed once the quest is done', () => {
        expect(Player.prototype.canEquipItem.call(player, gatedOn('rs:lost_city'))).toEqual({ equipable: true, missingRequirements: [] });
    });

    it('is refused before, naming the quest', () => {
        expect(Player.prototype.canEquipItem.call(player, gatedOn('rs:monkey_madness'))).toEqual({
            equipable: false,
            missingRequirements: ['You must progress further in the monkey madness quest to equip this item.'],
        });
    });
});
