import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { type Colour, LOST, STAMPED_LETTER, Stage, carries, stateOf } from './stages';

/**
 * Lost City 377's itexam_journal.rs2, put together from both games' lines of today, several of them RuneScape's by its author's own word, less the expert's
 * name; and with the three lost things of the rework in place of its rocks.
 *
 * UNVERIFIED (MF-200): that they were so in 2006. A picture of the journal from after 22 August 2006 would settle it.
 */
const BEFORE: [level: number, skill: SkillName, name: string][] = [
    [10, 'agility', 'Agility'],
    [10, 'herblore', 'Herblore'],
    [25, 'thieving', 'Thieving'],
];
const notStarted = (player: Player): string =>
    journal(
        `I can start this quest by speaking to the ${red('Examiner')} at\nthe ${red('Digsite Exam Centre.')}`,
        '',
        'To complete this quest I need:',
        '',
        ...BEFORE.map(([level, skill, name]) => {
            const line = `Level ${level} ${name}`;
            return player.skills.getLevel(skill, true) >= level ? done(line) : red(line);
        }),
    );

const BEGAN = done('I should speak to the Examiner about taking Earth\nScience Exams.');
const TAKES_LETTER = done('I should take the letter the Examiner has given me\nto the Curator of the Varrock Museum for his approval.');
const needsStamp = (player: Player): string =>
    carries(player, STAMPED_LETTER)
        ? journal(
              BEGAN,
              TAKES_LETTER,
              `I need to return the ${red('letter of recommendation')} from the\n${red('Curator of Varrock Museum')}, to the ${red('Examiner')} at the\nExam Centre for inspection.`,
          )
        : journal(
              BEGAN,
              `I should take the ${red('letter')} the ${red('Examiner')} has given me to\nthe ${red('Curator of the Varrock Museum')} for his approval.`,
          );
const HAD_LETTER = journal(
    BEGAN,
    TAKES_LETTER,
    done(
        'I need to return the letter of recommendation from the\nCurator of Varrock Museum, to the Examiner at the\nExam Centre for inspection.',
    ),
);

const WHO: Record<Colour, { asks: string; helps: string; lost: string; gave: string; may: string }> = {
    green: {
        asks: 'I need to speak to the student in the green top about the\nexams.',
        helps: 'I have agreed to help the student in the green top.',
        lost: 'He has lost his animal skull and thinks he may have\ndropped it around the digsite.\nI need to find it and return it to him.',
        gave: 'He gave me an answer to one of the questions on the first\nexam.',
        may: 'I should talk to him to see if he can help with my exams.',
    },
    purple: {
        asks: 'I need to speak to the student in the purple skirt about\nthe exams.',
        helps: 'I have agreed to help the student in the purple skirt.',
        lost: 'She has lost her lucky mascot and thinks she may have\ndropped it in a bush.\nI need to find it and return it to her.',
        gave: 'She gave me an answer to one of the questions on the\nfirst exam.',
        may: 'I should talk to her to see if she can help with my exams.',
    },
    orange: {
        asks: 'I need to speak to the student in the orange top about the\nexams.',
        helps: 'I have agreed to help the student in the orange top.',
        lost: 'He has lost his special cup and thinks he may have\ndropped it in the water.\nI need to find it and return it to him.',
        gave: 'He gave me an answer to one of the questions on the first\nexam.',
        may: 'I should talk to him to see if he can help with my exams.',
    },
};
const COLOURS: Colour[] = ['green', 'purple', 'orange'];

const errand = (player: Player, colour: Colour): string[] => {
    const { asks, helps, lost, gave, may } = WHO[colour];
    const { asked, told } = stateOf(player);
    if (told.includes(colour)) {
        return [done(asks), done(gave)];
    }
    if (!asked.includes(colour)) {
        return [asks];
    }
    return carries(player, LOST[colour]) ? [done(asks), done(helps), done(lost), may] : [done(asks), helps, lost];
};
const takesExam = (player: Player, which: string): string[] =>
    stateOf(player).told.length === COLOURS.length
        ? [
              `I should talk to the ${red('Examiner')} to take my ${which} exam. If I\nhave forgotten anything I can always ask the students\nagain.`,
          ]
        : [];

const PASSED = ['first', 'second', 'third'].map(which => done(`I have passed my ${which} Earth Science exam.`));
const passed = (exams: number): string => journal(HAD_LETTER, ...PASSED.slice(0, exams));

const firstExam = (player: Player): string =>
    journal(
        HAD_LETTER,
        `I need to study for my first exam. Perhaps the ${red('students')}\non the digsite can help?`,
        ...COLOURS.flatMap(colour => errand(player, colour)),
        ...takesExam(player, 'first'),
    );
const OPAL = 'I need to bring her an opal.';
const laterExam =
    (which: string, exams: number) =>
    (player: Player): string => {
        const { asked, told } = stateOf(player);
        return journal(
            passed(exams),
            `I need to study for my ${which} exam. Perhaps the three\n${red('students')} on the digsite can help me again?`,
            ...COLOURS.flatMap(colour => {
                const { asks } = WHO[colour];
                const isOwed = asked.includes(colour) && !told.includes(colour);
                return [told.includes(colour) || isOwed ? done(asks) : asks, ...(isOwed ? [OPAL] : [])];
            }),
            ...takesExam(player, which),
        );
    };

const IMPRESSED = done('I need a find from the site to impress the archaeological\nexpert at the Exam Centre.');
const TAKES_IT = done('I need to take the letter to a workman near a winch.');
const needsFind = (player: Player): string =>
    journal(
        passed(3),
        ...(stateOf(player).talismanWasSeen
            ? [IMPRESSED, `I need to take the ${red('letter')} to a workman near a ${red('winch.')}`]
            : [`I need a find from the site to impress the ${red('archaeological')}\n${red('expert')} at the Exam Centre.`]),
    );
const WENT_DOWN = journal(passed(3), IMPRESSED, TAKES_IT);
const LOOKED = done(
    'I need to investigate the dig shafts.\nI need to find a way to move the rocks blocking the way\nin the shaft. Perhaps someone else in these dig shafts\ncan help me.',
);
const COVERED = done('I covered the rocks in the cave with an explosive\ncompound.');
const BLEW_UP = journal(
    WENT_DOWN,
    LOOKED,
    COVERED,
    done('I need to ignite the explosive compound and blow up the\nrocks blocking the way.'),
);

export const DIGSITE_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: notStarted,
    [Stage.needsStamp]: needsStamp,
    [Stage.firstExam]: firstExam,
    [Stage.secondExam]: laterExam('second', 1),
    [Stage.thirdExam]: laterExam('third', 2),
    [Stage.needsFind]: needsFind,
    [Stage.mayGoDown]: journal(
        WENT_DOWN,
        `I need to ${red('investigate the dig shafts.')}`,
        'I need to find a way to move the rocks blocking the way\nin the shaft. Perhaps someone else in these dig shafts\ncan help me.',
    ),
    [Stage.compoundPoured]: journal(
        WENT_DOWN,
        LOOKED,
        COVERED,
        'I need to ignite the explosive compound and blow up the\nrocks blocking the way.',
    ),
    [Stage.wayIsOpen]: journal(
        BLEW_UP,
        `I should look for an interesting find in the secret room I\nfound, and show it to the ${red('archaeological expert')}\nat the Exam Centre.`,
    ),
    complete: journal(
        BLEW_UP,
        done(
            'I should look for an interesting find in the secret room I\nfound, and show it to the archaeological expert\nat the Exam Centre.',
        ),
        done('The expert was impressed with the Zarosian tablet that I\nfound, and I also discovered an ancient altar!'),
        done('I was rewarded for my findings.'),
        done('My work here is done.'),
        QUEST_COMPLETE,
    ),
};
