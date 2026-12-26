import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { isDone as hasHelpedTrufitus } from '@plugins/quests/jungle-potion/stages';
import { Lubufu, Stage, Tamayu, Tiadeche, Tinsay, stageOf, stateOf } from './stages';

/**
 * Lost City 289's tbwt_journal.rs2, line for line, its slips with it: "I have give him", "a burnt Jogre bones", "crochety".
 *
 * UNVERIFIED (CQ-109): how the lines stand apart, which Lost City had to guess, and every page of it. A film of a page would settle it.
 */
const apart = (lines: string[]): string[] => [...lines, ''];

const notBegun = (player: Player): string =>
    hasHelpedTrufitus(player)
        ? journal(
              `In ${red('Jungle Potion')}, ${red('Trufitus')} found ${red('Tai Bwo Wannai Village')} was safe to inhabit. To start this quest I must deliver the news to ${red('Timfraku')}, Chief of the village.`,
              '',
              'To complete this quest I need:',
              'Level 30 Cooking',
              'Level 15 Agility',
              'Level 5 Fishing',
              'High level Agility and Herblore is a distinct advantage.',
              `I also need to be able to defeat ${red('level 48 Jogres')}`,
          )
        : `I must complete ${red('Jungle Potion')} to start this quest`;

const headed = (name: string, isOver: boolean): string => (isOver ? done(`${name}:`) : red(`${name}:`));
const NOTHING = 'Nothing of interest.';

const ofTiadeche = (player: Player): string[] => {
    const { tiadeche } = stateOf(player);
    if (tiadeche === Tiadeche.unknown) {
        return [];
    }
    const caught = done('He has successfully caught a Karambwan.');
    const pages: Record<number, string[]> = {
        [Tiadeche.met]: [NOTHING],
        [Tiadeche.wantsKarambwan]: [`He will only return to the village once he has caught a\n${red('Karambwan')}.`],
        [Tiadeche.caughtKarambwan]: [caught],
        [Tiadeche.wantsManual]: [
            caught,
            `I must take a ${red('Karambwan vessel')} to ${red('Tinsay')} and retrieve ${red('crafting instructions')} for ${red('Tiadeche')}.`,
        ],
    };
    return apart([
        headed('Tiadeche', tiadeche >= Tiadeche.done),
        ...(pages[tiadeche] ?? [
            caught,
            done('I have taken a Karambwan vessel to Tinsay and have\nretrieved crafting instructions for Tiadeche.'),
        ]),
    ]);
};

const ofTinsay = (player: Player): string[] => {
    const { tinsay } = stateOf(player);
    if (tinsay === Tinsay.unknown) {
        return [];
    }
    const rum = done('I have given him sliced banana in Karamja rum.');
    const sandwich = done('I have given him a seaweed in monkey skin sandwich.');
    const pages: Record<number, string[]> = {
        [Tinsay.met]: [NOTHING],
        [Tinsay.wantsRum]: [`He requires ${red('banana in Karamja rum')} to repair the tribal statue`],
        [Tinsay.hadRum]: [rum],
        [Tinsay.wantsSandwich]: [
            rum,
            `He requires a ${red('seaweed in monkey skin sandwich')} to repair ${red('the tribal statue')} with.`,
        ],
        [Tinsay.hadSandwich]: [rum, sandwich],
        [Tinsay.wantsBones]: [
            rum,
            sandwich,
            `He requires ${red('burnt Jogre bones marinated in Karambwanji')} to ... repair the tribal statue with?`,
        ],
    };
    return apart([
        headed('Tinsay', tinsay >= Tinsay.done),
        ...(pages[tinsay] ?? [rum, sandwich, done('I have given him a burnt Jogre bones marinated in\nKarambwanji paste.')]),
    ]);
};

const AGILE = done("I have increased his agility to match the Shaikahan's.");
const ARMED = done('I have give him a stronger and Karambwan poisoned spear.');

const ofTamayu = (player: Player): string[] => {
    const { tamayu, agilityDoses, spear } = stateOf(player);
    const returnsOnce = `He will only return to the village once he has slain ${red('Shaikahan')}.`;
    switch (tamayu) {
        case Tamayu.unknown:
            return [];
        case Tamayu.met:
            return apart([headed('Tamayu', false), NOTHING]);
        case Tamayu.hunts:
            return apart([headed('Tamayu', false), returnsOnce]);
        case Tamayu.wasWatched:
            return [
                headed('Tamayu', false),
                ...apart([returnsOnce, 'He appears to be having difficulty in the hunt.']),
                ...(agilityDoses >= 4 ? [AGILE] : []),
                ...(spear.isGoodEnough && spear.poison === 'karambwan' ? apart([ARMED]) : []),
            ];
        default:
            return [
                headed('Tamayu', true),
                ...apart([
                    done('He will only return to the village once he has slain\nShaikahan.'),
                    done('He appears to be having difficulty in the hunt.'),
                ]),
                ...apart([AGILE, ARMED]),
                ...apart([done('Tamayu has slain the Shaikahan!')]),
            ];
    }
};

const ofLubufu = (player: Player): string[] => {
    const { lubufu, tiadeche } = stateOf(player);
    if (lubufu <= Lubufu.met) {
        return [];
    }
    const isBetrayed = lubufu >= Lubufu.accepted && tiadeche > Tiadeche.wantsKarambwan;
    return [
        headed('Lubufu', lubufu === Lubufu.done),
        ...apart([
            done('Lubufu is a crochety old fisherman just south of\nBrimhaven.'),
            done('He appears to have a local monopoly over the sale of\nKarambwan.'),
        ]),
        ...(lubufu > Lubufu.offeredHelp
            ? apart([
                  done('Lubufu has difficulty collecting bait, due to his age. I have\noffered to help collect bait. Lubufu has accepted.'),
                  done('Apparently the bait is Karambwanji, which shoal in a Holy\nLake south of Tai Bwo Wannai.'),
              ])
            : []),
        ...(lubufu === Lubufu.offeredHelp
            ? apart(['Lubufu has difficulty collecting bait, due to his age. I have offered to help collect bait.'])
            : []),
        ...(lubufu === Lubufu.wantsBait ? apart(['I need to give Lubufu 20 Karambwanji.']) : []),
        ...(lubufu >= Lubufu.hasBait ? apart([done('I have given Lubufu 20 Karambwanji.')]) : []),
        ...(lubufu === Lubufu.offers ? apart(['Lubufu has offered to train me as his apprentice.']) : []),
        ...(lubufu >= Lubufu.accepted
            ? apart([done('Lubufu has offered to train me as his apprentice.'), done("I have accepted Lubufu's offer.")])
            : []),
        ...(isBetrayed ? [done('I have betrayed the secret of the Karambwan to Tiadeche!')] : []),
    ];
};

const underWay = (player: Player): string => {
    const { tamayu, tinsay, tiadeche } = stateOf(player);
    const sons = { Tamayu: tamayu, Tinsay: tinsay, Tiadeche: tiadeche };
    const isEachFound = Object.values(sons).every(step => step > 0);
    return journal(
        isEachFound ? done('I have found the three sons of Timfraku:') : `I need to find the three sons of ${red('Timfraku')}:`,
        ...Object.entries(sons).map(([name, step]) => (step > 0 ? done(name) : red(name))),
        ...(stageOf(player) === Stage.sonsReturn
            ? [...apart([done('I have convinced them to return to the village.')]), ...apart([`I must speak with ${red('Timfraku')}.`])]
            : apart(['I need to convince them to return to the village.'])),
        ...ofTiadeche(player),
        ...ofTinsay(player),
        ...ofTamayu(player),
        ...ofLubufu(player),
    );
};

const over = (player: Player): string => {
    const { tamayu, tinsay, tiadeche } = stateOf(player);
    return journal(
        done(
            'Trufitus communed with the gods to determine Tai Bwo\nWannai Village is safe. I delivered the news to Timfraku,\nwho requested that I seek out his sons and return them to\nthe village.',
        ),
        '',
        done(
            'I had to help a depressed fisherman, betray another,\nassist in destroying an insurmountable beast and do\nunspeakable things to Jogre bones.',
        ),
        '',
        done('Mention was also made of a strange accident involving\nthese people, but they seem somewhat reluctant to\ndiscuss it.'),
        '',
        done('As a reward Timfraku gave me a stack of gold coins.'),
        '',
        ...(tamayu === Tamayu.rewarded
            ? apart([done('Tamayu has given me a Karambwan poisoned rune spear\nand has trained me in combat technique.')])
            : []),
        ...(tinsay === Tinsay.rewarded
            ? apart([
                  done(
                      "Tinsay has trained me in cooking technique. He also said\nhe'd done something to the tribal statue, though he didn't\nsay what.",
                  ),
              ])
            : []),
        ...(tiadeche === Tiadeche.rewarded
            ? apart([
                  done(
                      'Tiadeche has shown me how to properly cook Karambwan,\nis willing to sell them at a low price and has trained me in\nfishing technique.',
                  ),
              ])
            : []),
        QUEST_COMPLETE,
    );
};

export const TRIO_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: notBegun,
    [Stage.spokeToTimfraku]: notBegun,
    [Stage.askedForHelp]: notBegun,
    [Stage.started]: underWay,
    [Stage.sonsReturn]: underWay,
    [Stage.paid]: over,
    complete: over,
};
