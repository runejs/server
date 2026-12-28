import type { QuestJournalHandler } from '@engine/config/quest-config';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage } from './stages';

/**
 * Lost City 377's tree_journal.rs2.
 *
 * UNVERIFIED (CQ-120): every page: none of 2006 is known. A picture of each would settle it.
 */
const stolen = done('I spoke to King Bolren who told me that one of their orbs of\nprotection has been stolen by Khazard troops.');
const heard = journal(
    stolen,
    '',
    done('I spoke to Montai. The orb was in the Khazard stronghold\nNorth of the battlefield, but it was secure in there.'),
);
const fortified = journal(heard, '', done('I brought Montai logs to help fortify their defences.'));
const ready = journal(
    fortified,
    done('Now their defences were secure, they were ready to use\nthe Gnome Ballista to break through the enemy defences.'),
);
const fired = journal(
    ready,
    '',
    done('I found the three trackers and used their coordinates to fire\nthe ballista straight into the Khazard stronghold.'),
);
const recovered = journal(
    fired,
    done('With the stronghold breached by ballista fire, I was able to\nmake my way inside and recover the orb of protection.'),
);
const returned = journal(
    recovered,
    '',
    done(
        'I returned the orb to King Bolren, but while I was busy getting\nit the Khazard troops invaded the village and stole the\nremaining two orbs before heading north.',
    ),
);
const beaten = journal(
    returned,
    '',
    done("After a fierce battle I defeated the warlord who'd stolen\nthe orbs, and reclaimed them for the gnome people."),
);

export const VILLAGE_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Bolren')} at the center\nof the ${red('Tree Gnome maze')}, West of ${red('Port Khazard')}`,
        '',
        `I need to be able to defeat a ${red('level 112 Warlord')}`,
    ),
    [Stage.started]: journal(stolen, '', `${red('Commander Montai')}, ${red('North')} of the maze, can help me get it`),
    [Stage.heardMontai]: journal(heard, '', `I need to bring Montai ${red('logs')} to fortify their defences`),
    [Stage.gaveLogs]: journal(fortified, `I should speak to ${red('Montai')} again and see what to do next`),
    [Stage.seeksTrackers]: journal(
        ready,
        '',
        `I need to head into the ${red('Battlefield')} and find the ${red('three Gnome\ntrackers')} who have the ${red('firing coordinates')} and then fire the\n${red('ballista!')}`,
    ),
    [Stage.firedBallista]: journal(
        fired,
        `With the ${red('Khazard stronghold')} exposed I should get inside\nand retrieve the gnomes' ${red('orb of protection.')}`,
    ),
    [Stage.foundOrb]: journal(recovered, '', `I should return the ${red('orb')} to ${red('King Bolren')} immediately`),
    [Stage.returnedOrb]: journal(returned, '', `I should retrieve the ${red('two remaining orbs')} from the ${red('warlord')}`),
    [Stage.beatWarlord]: journal(beaten, '', `I should return them now to ${red('King Bolren')} where they belong`),
    complete: journal(
        beaten,
        '',
        done('I returned them to King Bolren, and was rewarded for all\nof my help to the Gnome people in recovering the orbs.'),
        '',
        done("I can now use the gnome's spirit tree to teleport around the\nworld to places that are linked to the spirit tree!"),
        '',
        QUEST_COMPLETE,
    ),
};
