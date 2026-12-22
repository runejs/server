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

describe('equipping an item above a level', () => {
    const at = (level: number) => ({
        skills: { hasLevel: (_skill: string, wanted: number) => level >= wanted },
        hasQuestRequirement: () => true,
    });
    const needing = (skills: Record<string, number>): ItemDetails =>
        ({ key: 'rs:test', equipmentData: { requirements: { skills } } }) as unknown as ItemDetails;
    const told = (skills: Record<string, number>, level = 1): string[] =>
        Player.prototype.canEquipItem.call(at(level), needing(skills)).missingRequirements!;
    const TOO_LOW = 'You are not a high enough level to use this item.';

    it('is refused in two lines', () => {
        expect(told({ attack: 40 })).toEqual([TOO_LOW, 'You need to have an attack level of 40.']);
        expect(told({ attack: 40 }, 40)).toEqual([]);
    });

    it('names every level it needs, those that are met too', () => {
        expect(told({ ranged: 70, agility: 50 }, 60)).toEqual([
            TOO_LOW,
            'You need to have a ranged level of 70 and an agility level of 50.',
        ]);
        expect(told({ attack: 42, magic: 42, prayer: 22 })).toEqual([
            TOO_LOW,
            'You need to have a magic level of 42, an attack level of 42 and a prayer level of 22.',
        ]);
    });

    it('goes by the real level, whatever a potion or a curse has made of it', () => {
        const drained = {
            ...at(40),
            skills: { hasLevel: (_skill: string, wanted: number, real?: boolean) => (real ? 40 : 1) >= wanted },
        };
        const boosted = {
            ...at(40),
            skills: { hasLevel: (_skill: string, wanted: number, real?: boolean) => (real ? 40 : 99) >= wanted },
        };
        expect(Player.prototype.canEquipItem.call(drained, needing({ attack: 40 })).equipable).toBe(true);
        expect(Player.prototype.canEquipItem.call(boosted, needing({ attack: 50 })).equipable).toBe(false);
    });

    it("has a Slayer item's own line", () => {
        expect(told({ slayer: 60 })).toEqual(['You need a Slayer level of 60 to use that item.']);
        expect(told({ attack: 50, slayer: 55 })).toEqual(['You need a Slayer level of 55 and a Attack level of 50 to use that item.']);
    });
});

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
