import type { QuestJournalHandler } from '@engine/config/quest-config';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Stage } from './stages';

/**
 * Lost City 377's fluffs_journal.rs2.
 *
 * UNVERIFIED (GC-11): its lines are from two films that are not on this disk and later than 2006 (68LT97Wx7aM, Nl-tT4d5wJY). A film of each page of
 * 2006 or 2007 would settle it.
 */
const ACCEPTED = done("I accepted the challenge of finding Gertrude's lost cat.");
const SPOKE = done("I spoke to Shilop, Gertrude's Son.");
const WONT_COME = done("I found the lost cat but it won't come back.");
const FED = done('I gave the cat milk and sardines.');
const GET_HER = `I still need to ${red('get her to follow me home')}.`;

const page =
    (...lines: string[]) =>
    (): string =>
        journal(...lines);

export const GERTRUDES_CAT_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: page(
        `I can start this quest by talking to ${red('Gertrude')}.`,
        `She can be found in a house south of the road leading`,
        `${red('west out of Varrock')}.`,
    ),
    [Stage.started]: page(ACCEPTED, '', `I need to ${red('speak to Shilop and Wilough')} at the ${red('marketplace')}.`),
    [Stage.paidBoy]: page(
        ACCEPTED,
        SPOKE,
        '',
        `I need to ${red('go to their play area')} and ${red('find the lost cat and')}`,
        `${red('return it to Gertrude')}.`,
    ),
    [Stage.gaveMilk]: page(ACCEPTED, SPOKE, WONT_COME, '', GET_HER),
    [Stage.gaveSardine]: page(ACCEPTED, SPOKE, WONT_COME, FED, '', GET_HER),
    [Stage.rescued]: page(
        ACCEPTED,
        SPOKE,
        done("The cat didn't follow me back."),
        FED,
        done('I gave Fluffs her kitten back.'),
        '',
        'She ran off home.',
    ),
    complete: page(
        done('I helped Gertrude to find her lost cat,'),
        done('I fed it and returned her missing kitten,'),
        done('Gertrude gave me my very own pet for a reward.'),
        '',
        QUEST_COMPLETE,
    ),
};
