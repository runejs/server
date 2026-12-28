import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { PRISON_KEY, Stage, hasMark, stageOf } from './stages';

/**
 * Lost City 377's troll_journal.rs2.
 *
 * UNVERIFIED (CB-107): every page: none of 2006 is known. A picture of each would settle it.
 */
const BOOTS = 'rs:climbing_boots';

const underWay = (player: Player): string => {
    const stage = stageOf(player);
    const eadgar = hasMark(player, 'freedEadgar');
    const pages: string[] = [];
    if (stage < Stage.freedGodric) {
        pages.push(`I promised ${red('Denulth')} that I would rescue ${red('Godric')} from the ${red('Troll\nStronghold')}`);
    }
    if (hasMark(player, 'wasToldByDad') || player.hasItemOnPerson(BOOTS)) {
        pages.push(done('I got some climbing boots from Tenzing.'));
    }
    if (stage < Stage.beatDad) {
        if (hasMark(player, 'wasToldByDad')) {
            pages.push(`I have to defeat the ${red('Troll Champion')} to get past the ${red('Arena')}`);
        }
        return pages.join('\n\n');
    }
    pages.push(done('I have defeated the Troll Champion.'));
    pages.push(
        hasMark(player, 'enteredStronghold')
            ? done('I have found my way into the Troll Stronghold')
            : `I have to find a way to get into the ${red('Troll Stronghold')}`,
    );
    if (stage >= Stage.enteredPrison) {
        pages.push(done('I have found my way into the prison.'));
    } else if (player.inventory.has(PRISON_KEY)) {
        pages.push(`${done('I have the prison key.')}\nI have to get into the ${red('prison')}`);
    } else {
        pages.push(`I have to find a way to get into the ${red('prison')}`);
    }
    if (stage >= Stage.freedGodric) {
        pages.push(
            `${done(`I've rescued Godric${eadgar ? ' and Mad Eadgar' : ''}.`)}\nI should return and tell ${red('Dunstan')} his son is safe.`,
        );
    } else if (stage === Stage.enteredPrison) {
        pages.push(`${eadgar ? `${done("I've rescued Mad Eadgar.")}\n` : ''}I have to rescue ${red('Godric')}`);
    }
    return pages.join('\n\n');
};

export const TROLL_STRONGHOLD_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Denulth')} in his tent at\nthe ${red('Imperial Guard Camp')} in ${red('Burthorpe')} after completing the\n${red('Death Plateau Quest')}`,
        '',
        'To complete this quest I need:',
        red('Level 15 Agility'),
        `I also need to be able to defeat a ${red('level 113 Troll')}`,
        `${red('Level 30 Thieving')} might be useful.`,
    ),
    ...Object.fromEntries(
        Object.values(Stage)
            .filter(stage => stage !== Stage.notStarted)
            .map(stage => [stage, underWay]),
    ),
    complete: (player: Player) =>
        journal(
            done('I got some climbing boots from Tenzing.'),
            '',
            done('I have defeated the Troll Champion.'),
            '',
            done('I have found my way into the Troll Stronghold'),
            '',
            done('I have found my way into the prison.'),
            '',
            done(`I've rescued Godric${hasMark(player, 'freedEadgar') ? ' and Mad Eadgar' : ''}.`),
            '',
            done('I talked to Dunstan and he gave me the Law Talisman\nas a token of thanks!'),
            '',
            QUEST_COMPLETE,
        ),
};
