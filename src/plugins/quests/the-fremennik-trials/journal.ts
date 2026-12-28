import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { FLEECE } from './lalli';
import { BLESSED_LYRE, BRANCH, LYRE, UNSTRUNG, WOOL } from './lyre';
import { TradeStep, type Trial, VOTES_NEEDED, fremennikName, owns, stateOf, trialOf, votesOf } from './stages';

/**
 * viking_journal.rs2, whose first page is off a film and whose others are Old School's.
 *
 * UNVERIFIED (FT-18): every page but the first: none of 2006 is known. A picture of each would settle it.
 */
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];

const votesSoFar = (votes: number): string => {
    if (votes === 0) {
        return `I don't have any votes yet\nI should try and find some of the ${red('council members')}`;
    }
    if (votes >= VOTES_NEEDED) {
        return `I have ${red('seven votes')}! I should go speak to ${red('Brundt')} again`;
    }
    return `I have ${red(COUNT[votes])} vote${votes === 1 ? '' : 's'} so far`;
};

/** Each council member as the journal calls them, what they ask and what is left when they are won, in its order and with its full stops. */
const TRIALS: [trial: Trial, asks: string, won: string][] = [
    [
        'swensen',
        `The ${red('Navigator')} will vote for me if I can pass his trial\nI need to get from one end of his ${red('maze')} to the other`,
        "I now have the Navigator's vote at the council.",
    ],
    [
        'sigmund',
        `The ${red('Merchant')} will vote for me if I can pass his trial.\nSomeone in this town has a ${red('rare flower')} that he wants.`,
        "I now have the Merchant's vote at the council.",
    ],
    [
        'sigli',
        `The ${red('Hunter')} will vote for me if I can pass his trial.\nI need to ${red('track and defeat')} a creature called the ${red('Draugen')}`,
        "I now have the Hunter's vote at the council.",
    ],
    [
        'peer',
        `The ${red('Seer')} will vote for me if I can pass his trial\nI need to get from ${red('one side')} of his house to ${red('the other')}`,
        "I now have the Seer's vote at the council",
    ],
    [
        'thorvald',
        `The ${red('Warrior')} will vote for me if I can pass his trial\nI need to fight ${red('Koschei')} to the ${red('death')} in ${red('unarmed combat')}`,
        "I now have the Warrior's vote at the council",
    ],
    [
        'manni',
        `The ${red('Reveller')} will vote for me if I can pass his trial\nI need to defeat him in a ${red('drinking contest')} somehow!`,
        "I now have the Reveller's vote at the council",
    ],
    [
        'olaf',
        `The ${red('Bard')} will vote for me if I can pass his trial\nI must make myself ${red('a lyre')} and play it in the ${red('longhall')}`,
        "I now have the Bard's vote at the council.",
    ],
];

/** What the lyre still wants, by what of it they own. */
const ofTheLyre = (player: Player): string[] => {
    const has = (...keys: string[]): boolean => keys.some(key => owns(player, key));
    const now = has(BLESSED_LYRE)
        ? `Now I have an enchanted ${red('Lyre')} I should go play it at the\n${red('long hall')} to pass the ${red("Bard's trial")}`
        : has(LYRE)
          ? `Now I have my lyre, I should get it ${red('enchanted')}`
          : has(FLEECE, WOOL)
            ? `I now have some ${red('golden wool')} to string my lyre`
            : has(UNSTRUNG)
              ? `Now I have an unstrung lyre, I should get it ${red('strung')}`
              : has(BRANCH)
                ? `Now I have musical wood, I should ${red('craft')} it into a ${red('lyre')}`
                : undefined;
    return [
        `First I need to get some ${red('wood')} from a special musical tree`,
        `Next I need to get some ${red('Golden Wool')} from a local troll`,
        `Finally I need to get the ${red('Lake Spirit')} to ${red('enchant my lyre')}`,
        ...(now ? [now] : []),
    ];
};

/** Whose wish the player has heard last, of those in the chain. */
const WISHES: Partial<Record<TradeStep, string>> = {
    [TradeStep.olaf]: `The ${red('bard')} is looking for some ${red('new boots')}...`,
    [TradeStep.yrsa]: `The ${red('shopkeeper')} is looking for a ${red('tax reduction')}...`,
    [TradeStep.brundt]: `The ${red('chieftan')} wants a ${red('map of new hunting grounds')}...`,
    [TradeStep.sigli]: `The ${red('hunter')} is looking for a ${red('custom bowstring')}...`,
    [TradeStep.skulgrimen]: `The ${red('armourer')} is looking for a ${red('rare inedible fish')}...`,
    [TradeStep.fisherman]: `The ${red('fisherman')} is looking for a ${red('map of fishing spots')}...`,
    [TradeStep.swensen]: `The ${red('navigator')} is looking for a ${red('weather forecast')}...`,
    [TradeStep.peer]: `The ${red('seer')} is looking for a ${red('warrior to be his bodyguard')}...`,
    [TradeStep.thorvald]: `The ${red('warrior')} is looking for a ${red('champions token')}...`,
    [TradeStep.manni]: `The ${red('reveller')} is looking for a ${red('legendary cocktail')}...`,
    [TradeStep.thora]: `All ${red('Askeladden')} wants is ${red('some money')}!`,
};
const ofTheFlower = (player: Player): string[] => {
    const wish = WISHES[stateOf(player).trade ?? TradeStep.started];
    return wish ? [wish] : [];
};

const ofTheTrials = (player: Player): string[] =>
    TRIALS.flatMap(([trial, asks, won]) => {
        const state = trialOf(player, trial);
        if (state !== 'started') {
            return state === 'won' ? [done(won)] : [];
        }
        return [asks, ...(trial === 'olaf' ? ofTheLyre(player) : trial === 'sigmund' ? ofTheFlower(player) : [])];
    });

export const FREMENNIK_TRIALS_JOURNAL: QuestJournalHandler = {
    0: journal(
        `I can start this quest by speaking to ${red('Chieftain Brundt')} in\nthe ${red('Fremennik Longhall')}, which is in the town of ${red('Rellekka')}\nto the north of ${red('Sinclair Mansion')}.`,
        'To complete the quest I need:',
        red('Level 40 Woodcutting\nLevel 40 Crafting\nLevel 25 Fletching'),
        `I must also be able to defeat a ${red('level 69 enemy')} and must\nnot be afraid of ${red('combat without any weapons or armour')}`,
    ),
    1: (player: Player) =>
        journal(
            done(
                'I spoke to Brundt the Fremennik chieftan, and he told me\nthat I could join their tribe if I could pass some trials\nand get seven of the twelve council members votes.',
            ),
            votesSoFar(votesOf(player)),
            ...ofTheTrials(player),
        ),
    complete: (player: Player) =>
        journal(
            done(
                'I made my way to the far north of Kandarin and found the\nBarbarian hometown of Rellekka. The tribe that live there\ncall themselves the Fremennik, and offered me the chance\nto join them if I could pass their trials.\nI managed to persuade seven of the twelve council of\nelders to vote for me at their next meeting, and became\nan honorary member of the Fremennik.',
            ),
            '',
            QUEST_COMPLETE,
            'They also gave me a new name:',
            red(fremennikName(player)),
        ),
};
