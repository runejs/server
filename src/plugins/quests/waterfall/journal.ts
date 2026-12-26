import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { AMULET, Stage, URN, carries, stateOf } from './stages';

/**
 * Lost City 377's waterfall_journal.rs2, line for line: it has its pages from films.
 *
 * UNVERIFIED (CQ-106): none of those films is on this disk, nor any other of the pages. Any of them would settle its page.
 */
const almera = done(
    "I spoke to Almera in a house close to the Baxtorian\nwaterfall. Her son was missing so I offered to help find\nhim. The boy, Hudon's looking for treasure in the waterfall.",
);
const hudon = done(
    'I found Hudon a short raft ride down the river. He is\nconvinced there is treasure here somewhere. Maybe I\nneed to do a little research.',
);
const theBook = done(
    'I found a book in the tourist office about Baxtorian. The\nbook tells of a sad love story about 2 elf lovers. It ends\nwith Baxtorian withdrawing to his home under the waterfall\nafter his wife dies. It is told that only Glarial could enter\ntheir home.',
);
const pebbleForTheTomb = "The book also mentions Glarial's tomb and a pebble, it\nappears that the pebble is used to enter the tomb.";
const hiddenByGolrie = "From what I understand Glarial's pebble was hidden in a\ncave under the Tree Gnome Village by Golrie's ancestors.";
const enteredTomb = done('I have managed to enter the tomb of Glarial.');
const enteredFalls = done("Inside the tomb I found Glarial's Amulet and used it to\nenter Baxtorian Falls.");

/** Each on its own, a line left empty between them. */
const parts = (...paragraphs: string[]): string => journal(...paragraphs.flatMap((each, n) => (n ? ['', each] : [each])));

const upToTheTomb = [almera, hudon, theBook, done(`${pebbleForTheTomb}\n${hiddenByGolrie}`)];

const inTheTomb = (player: Player): string => {
    if (carries(player, AMULET)) {
        return journal(
            enteredTomb,
            done('There must be something that will help me down here.'),
            '',
            "Inside the tomb I found Glarial's amulet and\nashes. I wonder if I can find my way into\nBaxtorian's home through the waterfall?",
        );
    }
    return journal(
        enteredTomb,
        ...(carries(player, URN) ? ["I found Glarial's Urn within the tomb.\nI should keep looking to see what else I can find."] : []),
        'There must be something that will help me down here.',
    );
};

export const WATERFALL_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: parts(
        `I can start this quest by speaking to ${red('Almera')} in her house\nnext to the ${red('Baxtorian Falls')}.`,
        `I need to be able to fight ${red('Level 84 Giants')}.`,
    ),
    [Stage.started]: parts(
        `I spoke to ${red('Almera')} in a house close to the Baxtorian\nwaterfall. Her son was missing so I offered to help find\nhim. The boy, ${red("Hudon's")} looking for treasure in the\nwaterfall.`,
    ),
    [Stage.spokenToHudon]: parts(
        almera,
        'I found Hudon a short raft ride down the river. He is\nconvinced there is treasure here somewhere. Maybe I\nneed to do a little research.',
    ),
    [Stage.readBook]: (player: Player) =>
        parts(
            almera,
            hudon,
            theBook,
            journal(
                `The book also mentions ${red("Glarial's tomb")} and a pebble, it\nappears that the pebble is used to enter the tomb.`,
                stateOf(player).golrieHasKey
                    ? done(hiddenByGolrie)
                    : `From what I understand ${red("Glarial's pebble")} was hidden in a\ncave under the ${red('Tree Gnome Village')} by ${red("Golrie's")} ancestors.`,
            ),
        ),
    [Stage.enteredTomb]: (player: Player) => parts(...upToTheTomb, inTheTomb(player)),
    [Stage.enteredFalls]: parts(
        ...upToTheTomb,
        enteredTomb,
        `Inside the tomb I found ${red("Glarial's Amulet")} and used it to\nenter ${red('Baxtorian Falls')}. I should look around and see if I\ncan find the treasure.`,
    ),
    [Stage.enteredPillars]: parts(
        ...upToTheTomb,
        enteredTomb,
        enteredFalls,
        `I found a ${red('Chalice')} within ${red('Baxtorian Falls')} which looks like it\ncontains ${red("Baxtorian's Treasure")}. However, it is floating out\nof reach. I'll need to work out how to get to it.`,
    ),
    [Stage.placedAmulet]: parts(
        ...upToTheTomb,
        enteredTomb,
        enteredFalls,
        `I found a ${red('Chalice')} within ${red('Baxtorian Falls')} which looks like it\ncontains ${red("Baxtorian's Treasure")}. The ${red('Chalice')} was floating\nout of reach but I worked out how to raise the floor to get\nto it. Now I just need to retrieve the treasure from it.`,
    ),
    complete: parts(
        ...upToTheTomb,
        enteredTomb,
        enteredFalls,
        done(
            "I found a Chalice within Baxtorian Falls which contained\nBaxtorian's Treasure. The Chalice was floating out of reach\nbut I worked out how to raise the floor to get to it. I then\nmanaged to obtain the treasure by swapping it for Glarial's\nAshes.",
        ),
        QUEST_COMPLETE,
    ),
};
