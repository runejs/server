import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';

/** What Doric asks for, and what the journal calls it. */
export const MATERIALS: [itemKey: string, amount: number, called: string][] = [
    ['rs:clay', 6, 'Clay'],
    ['rs:copper_ore', 4, 'Copper Ore'],
    ['rs:iron_ore', 2, 'Iron Ore'],
];

/**
 * 2009scape's DoricsQuest journal.
 *
 * UNVERIFIED (MF-147): that what the player has enough of is struck through, as Lost City 377 has it and as films show it in Sheep Shearer's
 * and Ernest's; 2009scape strikes nothing here. A film of this journal with the ores in the pack would settle it.
 */
export const DORICS_QUEST_JOURNAL: QuestJournalHandler = {
    0: journal(
        `I can start this quest by speaking to ${red('Doric')} who is ${red('North of Falador')}.`,
        `There aren't any requirements but ${red('Level 15 Mining')} will help.`,
    ),
    10: ({ inventory }: Player) =>
        journal(
            done(`I have spoken to Doric. He agreed to let me use his anvils if I bring him some materials.`),
            `I need to collect the following materials and bring them all to ${red('Doric')}:`,
            ...MATERIALS.map(([itemKey, amount, called]) => (inventory.amount(itemKey) >= amount ? done : red)(`${amount} ${called}.`)),
        ),
    complete: journal(
        done(`I have spoken to Doric.`),
        done(`I have collected some Clay, Copper Ore, and Iron Ore.`),
        done(`Doric rewarded me for all my hard work.`),
        done(`I can now use Doric's Anvils whenever I want.`),
        QUEST_COMPLETE,
    ),
};
