import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { DONE, STAFF, Stage, owns, stageOf } from './stages';

/**
 * Lost City 377's ikov_journal.rs2, which has it from films of Old School and RuneScape 3.
 *
 * UNVERIFIED (CQ-117): every page: none of 2006 is known. A picture of each would settle it.
 */
const asked = done(
    'Lucien has asked me to retrieve the Staff of Armadyl from\nthe Temple of Ikov. The entrance is near Hemenster. He has\ngiven me a pendant so I can enter the chamber of fear.',
);
const toCavern = journal(
    asked,
    done('I have entered the chamber of fear. I found a trap on a\nlever and have disabled it. I pulled the lever.'),
    done('I have found some boots of lightness. I have entered the\nIce Cavern and found some arrows made of ice.'),
);
const killedWarrior = journal(
    asked,
    done(
        'I have entered the chamber of fear. I found a trap on a\nlever and have disabled it. I pulled the lever; I went into\nanother chamber and was attacked by a Fire Warrior! I\nkilled it using arrows made of ice and my trusty bow.',
    ),
);
const wasSentOver = done('My path was blocked by lava. Winelda teleported me across\nafter I got her twenty limpwurt roots.');
const hasStaff = `I now have the staff. ${red('Lucien')} said that he would be staying\nin his ${red('house north of Varrock')}`;

export const IKOV_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest at the ${red('Flying Horse Inn')} in\n${red('Ardougne')} by speaking to Lucien`,
        '',
        'I must have:',
        red('Level 42 thieving'),
        red('Level 40 ranged'),
    ),
    [Stage.started]: `${red('Lucien')} has asked me to retrieve the ${red('Staff of Armadyl')} from\nthe ${red('Temple of Ikov')}. The entrance is near ${red('Hemenster')}. He has\ngiven me a ${red('pendant')} so I can enter the ${red('chamber of fear.')}`,
    [Stage.disabledTrap]: toCavern,
    [Stage.pulledLever]: toCavern,
    [Stage.beatWarrior]: killedWarrior,
    [Stage.metWinelda]: journal(
        killedWarrior,
        '',
        `My path is blocked by lava. ${red('Winelda')} will teleport me across\nif I first get her ${red('twenty limpwurt roots')}`,
    ),
    [Stage.crossedLava]: (player: Player) => journal(killedWarrior, '', wasSentOver, ...(owns(player, STAFF) ? ['', hasStaff] : [])),
    [Stage.helpsArmadyl]: journal(
        killedWarrior,
        '',
        `I agreed to help the ${red('Guardians of Armadyl')}, I will kill\n${red('Lucien')}. The guardians gave me a ${red('pendant')} that I will need\nto enable me to attack him`,
    ),
    complete: (player: Player) =>
        journal(
            asked,
            '',
            done(
                stageOf(player) === DONE.forLucien
                    ? 'I recovered the Staff of Armadyl from the Temple of Ikov.\nLucien was staying at his house north of Varrock. He said\nthat the staff had made him more powerful!'
                    : 'I agreed to help the Guardians of Armadyl. I killed\nLucien and banished him from this plane!',
            ),
            '',
            QUEST_COMPLETE,
        ),
};
