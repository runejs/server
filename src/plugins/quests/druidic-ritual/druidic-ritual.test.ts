import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { journalEntryFor } from '@engine/world/actor/player/quest';
import { meatDipped } from './cauldron';
import { DRUIDIC_RITUAL_JOURNAL } from './journal';
import { PRISON_DOORS, SUIT_BESIDE } from './prison-doors';
import { handOverMeats } from './sanfew';
import { ENCHANTED_MEATS, MEATS, QUEST_ID, Stage, hasAllEnchantedMeats } from './stages';

/** A player who carries `carried` (item keys) and is at `stage` of the quest, for Sanfew's hand-over. */
const playerAt = (stage: number, carried: string[]) => {
    const inventory = [...carried];
    const quest = { progress: stage as number | 'complete', complete: false };
    const player = {
        inventory: { has: (key: string) => inventory.includes(key) },
        getQuest: () => quest,
        removeFirstItem: jest.fn((key: string) => {
            const index = inventory.indexOf(key);
            if (index !== -1) {
                inventory.splice(index, 1);
            }
            return index;
        }),
        setQuestProgress: jest.fn((questId: string, progress: number) => {
            expect(questId).toBe(QUEST_ID);
            quest.progress = progress;
        }),
    };
    return { player, inventory, quest };
};

describe('Druidic Ritual', () => {
    it("keeps Lost City 377's druidquest varp for its stages", () => {
        expect(Stage).toEqual({ notStarted: 0, started: 1, spokenToSanfew: 2, givenIngredients: 3 });
    });

    it('enchants each of the four raw meats in the Cauldron of Thunder, and nothing else', () => {
        // The 435 cache's numbers: raw 2134, 2132, 2136, 2138; enchanted 523, 522, 524, 525
        expect(MEATS.map(meat => [gameId(meat.raw), gameId(meat.enchanted)])).toEqual([
            [2134, 523],
            [2132, 522],
            [2136, 524],
            [2138, 525],
        ]);
        expect(meatDipped(2134)?.name).toBe('raw rat meat');
        expect(meatDipped(2132)?.name).toBe('raw beef');
        expect(meatDipped(2136)?.name).toBe('raw bear meat');
        expect(meatDipped(2138)?.name).toBe('raw chicken');
        expect(meatDipped(523)).toBeUndefined();
        // Cooked chicken, and the raw chicken's note
        expect(meatDipped(2140)).toBeUndefined();
        expect(meatDipped(2139)).toBeUndefined();
    });

    it('wants all four enchanted meats at once', () => {
        expect(hasAllEnchantedMeats(key => ENCHANTED_MEATS.includes(key as (typeof ENCHANTED_MEATS)[number]))).toBe(true);
        expect(hasAllEnchantedMeats(key => key !== 'rs:enchanted_bear')).toBe(false);
        expect(hasAllEnchantedMeats(() => false)).toBe(false);
    });

    it('has Sanfew take one of each meat while he waits for them, and move the quest on', () => {
        const { player, inventory, quest } = playerAt(Stage.spokenToSanfew, [...ENCHANTED_MEATS, 'rs:enchanted_rat', 'rs:raw_beef']);
        expect(handOverMeats(player as unknown as Player)).toBe(true);
        expect(inventory).toEqual(['rs:enchanted_rat', 'rs:raw_beef']);
        expect(quest.progress).toBe(Stage.givenIngredients);
    });

    it('has Sanfew take nothing with a meat missing, or once he has them', () => {
        const missing = playerAt(Stage.spokenToSanfew, ['rs:enchanted_rat', 'rs:enchanted_beef', 'rs:enchanted_chicken']);
        expect(handOverMeats(missing.player as unknown as Player)).toBe(false);
        expect(missing.inventory).toHaveLength(3);
        expect(missing.quest.progress).toBe(Stage.spokenToSanfew);

        const given = playerAt(Stage.givenIngredients, [...ENCHANTED_MEATS]);
        expect(handOverMeats(given.player as unknown as Player)).toBe(false);
        expect(given.inventory).toHaveLength(4);
    });

    it("pairs the prison doors' leaves as the 435 map has them, each with the suit beside it", () => {
        expect(PRISON_DOORS).toEqual({ left: 2144, right: 2143, leftOpen: 1546, rightOpen: 1541 });
        expect([2143, 2144].map(leaf => [SUIT_BESIDE[leaf].x, SUIT_BESIDE[leaf].y])).toEqual([
            [2887, 9832],
            [2887, 9829],
        ]);
    });

    it('has a journal entry for every stage and for the quest complete', () => {
        for (const stage of [...Object.values(Stage), 'complete' as const]) {
            expect(journalEntryFor(DRUIDIC_RITUAL_JOURNAL, stage)).toBeDefined();
        }
        expect(DRUIDIC_RITUAL_JOURNAL[Stage.notStarted]).toContain('<col=800000>Kaqemeex</col>');
        expect(DRUIDIC_RITUAL_JOURNAL[Stage.spokenToSanfew]).toContain('<col=800000>Cauldron of Thunder</col>');
        expect(DRUIDIC_RITUAL_JOURNAL[Stage.givenIngredients]).toContain('<str>The ceremony required various meats');
        expect(DRUIDIC_RITUAL_JOURNAL.complete).toContain('<str>Kaqemeex then taught me the basics of the skill Herblore.</str>');
        expect(DRUIDIC_RITUAL_JOURNAL.complete).toContain('QUEST COMPLETE!');
    });
});
