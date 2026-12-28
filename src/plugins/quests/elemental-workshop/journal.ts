import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { METAL, Stage, stateOf } from './stages';

/**
 * Lost City 377's elemental_workshop_journal.rs2, which has each page from a picture of Old School's, breaks and all.
 *
 * UNVERIFIED (MF-197): that they were so in 2006. A picture of then would settle it.
 */
const LEVEL = 20;
const wants = (player: Player, skill: 'mining' | 'smithing' | 'crafting', line: string): string =>
    player.skills[skill].levelForExp >= LEVEL ? done(line) : red(line);

const foundBook = done(
    'I have found a battered book in a house in Seers Village.\nIt tells of magic ore and a workshop created to fashion it.',
);
const foundKey = journal(
    foundBook,
    '',
    done('Cutting open the spine of the book with a blade,\nI found a key hidden under the leather binding.'),
);
const WHERE = 'Where is this workshop and how do I get in?';

const below = (player: Player): string => {
    const { wheelTurns, bellowsMended, furnaceLit } = stateOf(player);
    const so = (isSo: boolean, ...lines: string[]): string[] => (isSo ? ['', done(lines.join('\n'))] : []);
    return journal(
        foundKey,
        '',
        done('I have found a secret door in the Seers Village smithy.'),
        '',
        done(WHERE),
        ...so(
            wheelTurns,
            'I managed to get the waterwheel in the northern water',
            'area going by turning some valves and pulling a lever.',
        ),
        ...so(bellowsMended, 'The bellows in the eastern air area are now fixed,', 'I just needed to stitch some leather over that hole.'),
        ...so(furnaceLit, 'I lit the furnace with lava taken from the trough,', 'using the stone bowl I found.'),
        '',
        ...(player.inventory.has(METAL)
            ? [
                  done('I have made a bar from the elemental ore.'),
                  'Now I just need to make something from it.',
                  '',
                  'All I need to do now is make the shield.',
              ]
            : ['There is obviously lots to do here.']),
    );
};

export const WORKSHOP_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: (player: Player): string =>
        journal(
            `I can start this quest by reading a\n${red('book')} found in ${red('Seers village')}.`,
            '',
            'Minimum requirements:',
            wants(player, 'mining', 'Level 20 Mining'),
            wants(player, 'smithing', 'Level 20 Smithing'),
            wants(player, 'crafting', 'Level 20 Crafting'),
        ),
    [Stage.started]: (player: Player): string => {
        const state = stateOf(player);
        if (state.beenDown) {
            return below(player);
        }
        return journal(state.foundKey ? foundKey : foundBook, '', WHERE);
    },
    complete: journal(
        foundBook,
        '',
        done('After fixing up the old workshop machinery, collecting ore\nand smelting it I was able to create an Elemental Shield.'),
        '',
        QUEST_COMPLETE,
    ),
};
