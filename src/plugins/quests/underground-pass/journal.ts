import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { Item, Stage, carries, dollIsWhole, isOnDoll, notesOf, stageOf } from './stages';

/**
 * Lost City 377's upass_journal.rs2.
 *
 * UNVERIFIED (CB-127): the words and how the lines break, for which it names no source; neither film of 2007 opens the page. A film of one would settle it.
 */
const FIRE_ARROWS = ['bronze', 'iron', 'steel', 'mithril', 'addy', 'rune'].flatMap(metal => [
    `rs:${metal}_fire_arrows`,
    `rs:${metal}_fire_arrows_lit`,
]);
const knowsOfArrows = (player: Player): boolean =>
    carries(player, Item.cloth) || FIRE_ARROWS.some(arrows => player.hasItemOnPerson(arrows));

const KING_ASKED = done('King Lathas asked me to meet a tracker named Koftik. He\ncan be found by a cave entrance in far West Ardougne.');
const MET_KOFTIK = done(
    'I have met Koftik. He fears these caves, but he agreed to\nhelp. He said to meet him at the bridge inside the cave.',
);
const AT_THE_BRIDGE = done(
    "I have met Koftik at an underground river where there is a\ndrawbridge. But it's held up by ropes and pulleys. Koftik\nfound a damp cloth amongst the charred remains of some\narrows.",
);
const CROSSED = done('I managed to cross the bridge by shooting the stay rope\nwith a burning arrow. I guess the only way now is onwards.');
const BURNT_ORBS = done('After destroying four orbs I was able to climb down a well.');
const WATCHED = "Something is watching me, I'm starting to understand\nKoftik's fear.";
const SECOND_WELL = done(
    "I have found yet another well. Upon it an inscription says\nthat I must 'feed' it three crests and a creature's remains.",
);
const FED_WELL = "After 'feeding' crests and a horn to the well I was able to\npass through the double doors that lead to a huge cavern.";
const SAW_KOFTIK = done(
    'I have seen Koftik again, I fear for his sanity. In his raving\nhe did mention dwarfs that live in the south of this cavern.',
);
const MET_DWARFS = done(
    "I have met some dwarfs living here, the group leader said\nto seek Iban's advisor: a witch living on a platform above.",
);
const STOLE_DOLL = 'After distracting the witch with her cat I was able to steal a\ndoll and a book. The book may give some clues.';
const DEEPER = 'I must work my way deeper into these caverns.';

const dollsPage = (player: Player): string[] => [
    ...(isOnDoll(player, 'ashes')
        ? ['', "Having burned Iban's tomb, I was able to collect some of\nhis ashes. I rubbed some of the ash into the doll."]
        : []),
    ...(isOnDoll(player, 'blood')
        ? ['', 'I killed the huge blood-drinking spider, Kalrag. As it died I\nmanaged to smear some of its fluids onto the doll.']
        : []),
    ...(isOnDoll(player, 'shadow')
        ? ['', "Collecting Shadow was tough, but after defeating 3 demons\nI was able to open a chest. The doll now has Iban's\nshadow."]
        : []),
    ...(isOnDoll(player, 'dove')
        ? ['', "After searching some cages I found some dove bones.\nCrushing these over the doll imbued it with Iban's\nconscience"]
        : []),
    ...(dollIsWhole(player)
        ? [
              '',
              `I have completed the doll, all that remains is to face ${red('Iban')}.\nEven with the doll, how do I kill something that's dead?`,
          ]
        : []),
];

/** What is still before one at each stage, and above it what is behind, line under line. */
const untilTheCavern = (player: Player, stage: number): string[] => {
    if (stage === Stage.asked) {
        return [
            `King Lathas asked me to meet a tracker named ${red('Koftik')}. He\ncan be found by a ${red('cave entrance')} in far ${red('West Ardougne.')}`,
        ];
    }
    if (stage === Stage.metKoftik) {
        return knowsOfArrows(player)
            ? [
                  KING_ASKED,
                  '',
                  MET_KOFTIK,
                  '',
                  `I have met Koftik at an underground river where there is a\ndrawbridge. But it's held up by ${red('ropes')} and pulleys. Koftik\nfound a damp cloth amongst the charred remains of some\narrows.`,
              ]
            : [
                  KING_ASKED,
                  '',
                  `I have met Koftik. He fears these caves, but he agreed to\nhelp. He said to meet him at the ${red('bridge')} inside the cave.`,
              ];
    }
    const over = [KING_ASKED, '', MET_KOFTIK, '', AT_THE_BRIDGE, '', CROSSED];
    if (stage === Stage.overBridge) {
        return [
            ...over,
            '',
            DEEPER,
            ...(notesOf(player).readJournal
                ? [
                      '',
                      `I have found a journal, it tells of a ${red('well')} that I must enter,\nbut it's blocked due to too much holy energy in the area.`,
                  ]
                : []),
        ];
    }
    const down = [...over, '', BURNT_ORBS];
    if (stage === Stage.downWell) {
        return [...down, WATCHED, '', DEEPER];
    }
    const watched = [...down, done(WATCHED)];
    if (stage === Stage.killedUnicorn) {
        return [
            ...watched,
            '',
            notesOf(player).readWell
                ? `I have found yet another ${red('well')}. Upon it an inscription says\nthat I must 'feed' it ${red('three crests')} and a ${red("creature's remains")}.`
                : DEEPER,
        ];
    }
    return [...watched, '', SECOND_WELL];
};
const inTheCavern = (player: Player, stage: number): string[] => {
    const before = untilTheCavern(player, Stage.inCavern);
    if (stage === Stage.inCavern) {
        return notesOf(player).metMadKoftik
            ? [
                  ...before,
                  '',
                  done(FED_WELL),
                  '',
                  `I have seen Koftik again, I fear for his sanity. In his raving\nhe did mention ${red('dwarfs')} that live in the south of this cavern.`,
              ]
            : [...before, '', FED_WELL, '', 'Maybe I should do a little exploration down here.'];
    }
    const seen = [...before, '', done(FED_WELL), '', SAW_KOFTIK];
    if (stage === Stage.metNiloof) {
        return [
            ...seen,
            '',
            `I have met some dwarfs living here, the group leader said\nto seek Iban's advisor: a ${red('witch')} living on a platform above.`,
        ];
    }
    const met = [...seen, '', MET_DWARFS];
    if (stage === Stage.hasDoll && !(notesOf(player).onDoll?.length ?? 0)) {
        return [
            ...met,
            '',
            STOLE_DOLL,
            ...(notesOf(player).readHistory
                ? ['', 'The book tells of four elements that brought Iban back\nfrom the dead:', 'Flesh', 'Blood', 'Shadow', 'Conscience']
                : []),
        ];
    }
    const stole = [...met, '', done(STOLE_DOLL)];
    return stage === Stage.ibanIsDead
        ? [
              ...stole,
              '',
              `Throwing Iban's doll into the Well of the Damned, I sent him\nto meet his god. Knowing how forgiving Zamorak is, I\ndoubt I'll be seeing anything from him again.\nI must report back to ${red('the king')} and tell him about all this.`,
          ]
        : [...stole, ...dollsPage(player)];
};

const page = (player: Player): string => {
    const stage = stageOf(player);
    return journal(...(stage < Stage.inCavern ? untilTheCavern(player, stage) : inTheCavern(player, stage)));
};

export const UNDERGROUND_PASS_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: journal(`I can start this quest by speaking to ${red('King Lathas')} who is\nin ${red('East Ardougne')}.`),
    ...Object.fromEntries(
        Object.values(Stage)
            .filter(stage => stage !== Stage.notStarted)
            .map(stage => [stage, page]),
    ),
    complete: journal(
        done('I have informed King Lathas that I have destroyed Iban.\nHe told me that he would send magi to restore the well.'),
        '',
        QUEST_COMPLETE,
    ),
};
