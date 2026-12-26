import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { type Scorpion, Stage, hasCaught, isDone, stageOf } from './stages';

/**
 * Lost City 377's scorpcatcher_journal.rs2, line for line. Its first page lies on this disk (research/clones/quest-journals/quest_scorpcatcher,
 * 2012) and has the same words.
 *
 * UNVERIFIED (CQ-108): the other pages, from films that are not on this disk (rulbDoHlgQg, rk8N48dUG4Y): any of them would settle its page; and
 * where the second scorpion is, for which tip.it's guide of 10 May 2006 has other words. Lost City's was settled on (coordinator, 25 December 2026).
 */
const PRAYER = 31;
const SPOKEN = done(
    "I've spoken to Thormac in the Sorcerer's Tower south-west\nof Catherby. He's lost his pet Kharid Scorpions and needs\nmy help to find them.",
);

/** Where each is, as the seer sees it, struck through once it is caught. */
const PLACES: Record<Scorpion, { caught: string; wanted: string }> = {
    A: {
        caught: 'The first Kharid Scorpion is in a secret room near some\nnasty spiders with two coffins nearby.',
        wanted: `The first ${red('Kharid Scorpion')} is in a secret room near some\n${red('nasty spiders')} with two ${red('coffins')} nearby.`,
    },
    B: {
        caught: "The second Kharid Scorpion has been in a village of\nuncivilised-looking warriors in the east. It's been picked up\nby some sort of merchant.",
        wanted: `The second ${red('Kharid Scorpion')} has been in a ${red('village of\nuncivilised-looking warriors in the east')}. It's been picked up\nby some sort of ${red('merchant')}.`,
    },
    C: {
        caught: 'The third Kharid Scorpion is in some sort of upstairs room\nwith brown clothing on a table.',
        wanted: `The third ${red('Kharid Scorpion')} is in some sort of ${red('upstairs room')}\nwith ${red('brown clothing')} on a table.`,
    },
};

/** Each on its own, a line left empty between them. */
const parts = (...paragraphs: string[]): string => journal(...paragraphs.flatMap((each, n) => (n ? ['', each] : [each])));

const underWay = (player: Player): string => {
    const has = (scorpion: Scorpion): boolean => isDone(player) || hasCaught(player, scorpion);
    const place = (scorpion: Scorpion): string => (has(scorpion) ? done(PLACES[scorpion].caught) : PLACES[scorpion].wanted);
    const stage = stageOf(player);
    if (stage === Stage.started) {
        return parts(
            SPOKEN,
            `I need to go to the ${red("Seers' Village")} and talk to the ${red('Seers')}\nabout the lost ${red('Kharid Scorpions')}.`,
        );
    }
    const page = [SPOKEN, done("I've spoken to a Seer and been given the location of one\nof the Kharid Scorpions."), place('A')];
    if (stage === Stage.toldOfFirst) {
        page.push(
            `I'll need to talk to a ${red('Seer')} again ${has('A') ? 'now' : 'once'} I've caught the first\n${red('Kharid Scorpion')}.`,
        );
        return parts(...page);
    }
    page.push(place('B'), place('C'));
    if (isDone(player)) {
        page.push(done("I've spoken to Thormac and he thanked me for finding his\npet Kharid Scorpions."), QUEST_COMPLETE);
    } else if (has('A') && has('B') && has('C')) {
        page.push(`I need to take the ${red('Kharid Scorpions')} to ${red('Thormac')}.`);
    }
    return parts(...page);
};

export const SCORPION_CATCHER_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: (player: Player): string => {
        const level = `Level ${PRAYER} Prayer`;
        return journal(
            `I can start this quest by speaking to ${red('Thormac')} who is in the\n${red("Sorcerer's Tower")} south-west of ${red('Catherby')}.`,
            '',
            'Requirements:',
            player.skills.prayer.levelForExp >= PRAYER ? done(level) : red(level),
        );
    },
    [Stage.started]: underWay,
    [Stage.toldOfFirst]: underWay,
    [Stage.toldOfAll]: underWay,
    complete: underWay,
};
