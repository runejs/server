import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { ROCK, Stage } from './stages';

/**
 * Lost City 377's grandtree_journal.rs2, from Old School's videos.
 *
 * UNVERIFIED (CQ-119): every page: none of 2006 is known. A picture of each would settle it.
 */
const asked = done(
    'King Narnode has told me that the Grand Tree is dying and\nhas asked me to help. I have taken a bark sample from the\nGrand tree from King Narnode to Hazelmere.',
);
const translated = journal(
    asked,
    done(
        'Hazelmere took the bark sample and gave me a message\nthat I translated and passed on to Kind Narnode. It seems\nthat Daconia rocks are killing the Grand tree!',
    ),
    '',
);
const told = journal(translated, done('On instructions from the King, I found Glough to tell him\nabout the Daconia rocks.'));
const blamed = journal(told, done('I told Glough about the Daconia rocks and he blames it on\nhumans.'));
const met = journal(blamed, done('I found Charlie, the prisoner, and talked to him.'));
const agreed = journal(met, done("I spoke to Charlie and agreed to search Glough's house,\nwhich is just in front of the Grand Tree."));
const freed = journal(agreed, done('Glough threw me in prison but the King freed me!'), '');
const crashed = journal(freed, done('I crash landed in Karamja jungle and made my way to the\nshipyard.'));
const invoiced = journal(crashed, done("I have an invoice that the foreman had. I need to find\nmore proof of Glough's plans."));
const planned = journal(
    invoiced,
    done("I asked Anita, Glough's girlfriend, for the keys to Glough's\nchest."),
    done("I found invasion plans in Glough's chest!"),
);
const opened = journal(planned, done("I used the twigs to open a trap door in Glough's house."), '');
const beaten = journal(opened, done('I defeated the Black Demon that Glough set on me! Glough\nfled like the coward he really is.'), '');
const reported = journal(beaten, done('I should talk the King and tell him what happened.'), '');

export const TREE_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: (player: Player) =>
        journal(
            `I can start this quest at the ${red('Grand Tree')} in the ${red('Gnome\nStronghold')} by speaking to ${red('King Narnode Shareen')}.`,
            '',
            'I must have:',
            player.skills.agility.levelForExp >= 25 ? done('Level 25 Agility.') : red('Level 25 Agility.'),
            red('High enough combat to defeat a level 172 demon.'),
        ),
    [Stage.started]: `${red('King Narnode')} has told me that the Grand Tree is dying and\nhas asked me to help. He has asked me to take a ${red('sample of\nbark')} to the gnome ${red('Hazelmere')} who lives on an island east\nof ${red('Yanille.')} I will need to ${red('translate')} what he says using the\n${red('translation book')} Narnode gave me.`,
    [Stage.heardHazelmere]: journal(
        asked,
        `${red('Hazelmere')} took the bark sample and gave me a ${red('message')}\nthat I need to ${red('translate')} using the ${red('translation book.')} I then\nneed to give the message to ${red('King Narnode.')}`,
    ),
    [Stage.toldKing]: journal(
        translated,
        `The King wants me to tell ${red('Glough')} about the Daconia rocks.\nHe lives in a ${red('tree house')} just in front of the ${red('Grand Tree.')}`,
    ),
    [Stage.toldGlough]: journal(
        told,
        `I told ${red('Glough')} about the Daconia rocks and he blames it on\nhumans. Maybe I should have a chat with ${red('King Narnode')}.`,
    ),
    [Stage.maySeePrisoner]: journal(
        blamed,
        `${red('King Narnode')} said I can speak to ${red('Charlie')}, the prisoner at\nthe ${red('top')} of the ${red('Grand Tree.')}`,
    ),
    [Stage.heardPrisoner]: journal(
        met,
        `I spoke to ${red('Charlie')} and agreed to ${red("search Glough's house")},\nwhich is just in front of the ${red('Grand Tree')}.`,
    ),
    [Stage.foundJournal]: journal(agreed, `I found ${red("Glough's journal")} in his tree house.\nI should go speak to him again.`),
    [Stage.outOfPrison]: journal(
        freed,
        `${red('King Narnode')} has told me to use the ${red('glider. Charlie')} told me\nto go to the ${red('shipyard')} in the ${red('Karamja jungle')} and speak to\nthe ${red('foreman')}. The password is ${red('Ka-Lu-Min')}`,
    ),
    [Stage.hasOrder]: journal(crashed, `I have an ${red('invoice')} that the foreman had. I need to find\nmore proof of Glough's plans.`),
    [Stage.heardOfKey]: journal(
        invoiced,
        `${red('Charlie')} has suggested I ask ${red('Anita')} for the ${red('keys')}\nto ${red("Glough's chest.")} She lives west of the ${red('toad swamp.')}`,
    ),
    [Stage.foundPlans]: journal(planned, 'I should talk to the King and see what he says...'),
    [Stage.gotTwigs]: journal(
        planned,
        `${red('King Narnode')} isn't convinced but gave me some ${red('twigs')}\nfound at Glough's house. I wonder what they are for?`,
    ),
    [Stage.openedTrapdoor]: journal(opened, `I should investigate what's behind the ${red('trap door')} in Glough's\nhouse.`),
    [Stage.beatDemon]: journal(
        beaten,
        `I should talk to ${red('King Narnode')} and tell him what happened.\nHe should be in these caves somewhere.`,
    ),
    [Stage.searchesRoots]: (player: Player) =>
        journal(
            reported,
            player.inventory.has(ROCK)
                ? `${red('King Narnode')} has seen the light. I have found a ${red('Daconia\nrock')} that was hidden amongst the ${red("Grand Tree's roots.")}\n${red('I need to give it to the King.')}`
                : `${red('King Narnode')} has seen the light. I need to find a ${red('Daconia\nrock')} that is hidden amongst the ${red("Grand Tree's roots.")}`,
        ),
    complete: journal(
        reported,
        done('King Narnode has seen the light. I found the last of the\nDaconia rocks and the Grand Tree is safe.'),
        '',
        QUEST_COMPLETE,
    ),
};
