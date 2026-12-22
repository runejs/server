import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { OIL_CAN, PRESSURE_GAUGE, RUBBER_TUBE, Stage } from './stages';

/**
 * 2009scape's ErnestTheChicken journal, its wording kept ("Dr Oddenstein"), its first and last pages with the breaks and
 * empty lines of OSRS before its rewrite (Indio3's quest-journals, quest_haunted), the others with Lost City 377's. At the second stage 2009scape lists the
 * parts over lines 10-12, on top of its own first lines; here they follow the goal, each struck once carried.
 */
const spokenToVeronica = done(`I have spoken to Veronica`);

const part = (player: Player, itemKey: string, name: string): string => (player.inventory.has(itemKey) ? done(name) : red(name));

export const ERNEST_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Veronica')} who is\noutside ${red('Draynor Manor')}`,
        '',
        `There aren't any requirements for this quest`,
    ),
    [Stage.started]: journal(
        spokenToVeronica,
        '',
        `I need to find ${red('Ernest')}`,
        `He went into ${red('Draynor Manor')} and hasn't returned`,
    ),
    [Stage.spokenToOddenstein]: (player: Player) =>
        journal(
            spokenToVeronica,
            '',
            done(`I've spoken to Dr Oddenstein, and discovered Ernest is a\nchicken`),
            '',
            `I need to bring ${red('Dr Oddenstein')} parts for his machine`,
            part(player, OIL_CAN, '1 Oil Can'),
            part(player, PRESSURE_GAUGE, '1 Pressure Gauge'),
            part(player, RUBBER_TUBE, '1 Rubber Tube'),
        ),
    complete: journal(
        spokenToVeronica,
        '',
        done(`I have collected all the parts for the machine`),
        '',
        done(`Dr Oddenstein thanked me for helping fix his machine`),
        done(`We turned Ernest back to normal and he rewarded me`),
        QUEST_COMPLETE,
    ),
};
