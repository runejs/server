import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { FLOCKS, type Flock, Sheep, Stage, allAreBurnt, stateOfSheep } from './stages';

/**
 * Lost City 377's sheepherder_journal.rs2. The first page is on a picture of Old School's (research/clones/quest-journals), line for line.
 *
 * UNVERIFIED (MF-194): the others, which Lost City took from RuneScape 3, breaks and red words and all. A picture of each would settle it.
 */
const accepted = [
    done('Councillor Halgrive asked me to dispose of four\nplague-bearing sheep just north of Ardougne\nand I accepted.'),
    done('He gave me some poisoned sheep feed to do this.'),
    '',
];
const boughtSuit = [
    done('I bought some protective clothing from Dr Orbon in the\nchapel north of Ardougne Zoo. I could now kill the sheep.'),
    '',
];
const herded = [
    done(
        'I equipped a prod and then I used it to herd the diseased\nsheep to a pen where I could safely kill them and\nincinerate their bones.',
    ),
    '',
];

const NAMES = ['first', 'second', 'third', 'fourth'];
const lineOf = (player: Player, flock: Flock): string => {
    const which = NAMES[FLOCKS.indexOf(flock)];
    const state = stateOfSheep(player, flock);
    if (state === Sheep.burnt) {
        return done(`I have killed the ${which} sheep and incinerated its bones.`);
    }
    if (state === Sheep.roams) {
        return `I must find the ${which} sheep and herd it to the pen.`;
    }
    return player.inventory.has(flock.bones)
        ? `I have killed the ${which} sheep. Now I must\nincinerate its ${red('bones')}.`
        : `I have herded the ${which} sheep to the pen. Now I must kill\nit safely.`;
};

const herdsSheep = (player: Player): string =>
    allAreBurnt(player)
        ? journal(
              ...accepted,
              ...boughtSuit,
              ...herded,
              `I should return to ${red('Councillor Halgrive')} to collect the\nreward he has promised me for my hard work.`,
          )
        : journal(...accepted, ...boughtSuit, ...FLOCKS.flatMap(flock => [lineOf(player, flock), '']));

export const HERDER_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(
        `I can start this quest by speaking to ${red('Councillor Halgrive')}\nnear to the ${red('Zoo')} in ${red('East Ardougne')}.`,
    ),
    [Stage.needsSuit]: journal(
        ...accepted,
        `I need to get some protective clothing from ${red('Dr Orbon')} who\nis in the church just north of ${red('Ardougne Zoo')}`,
    ),
    [Stage.herdsSheep]: herdsSheep,
    complete: journal(
        ...accepted,
        ...boughtSuit,
        ...herded,
        done('I returned to let Councillor Halgrive know that the plagued\nsheep were no more and claimed my reward.'),
        QUEST_COMPLETE,
    ),
};
