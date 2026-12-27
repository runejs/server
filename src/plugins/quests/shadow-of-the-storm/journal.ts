import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import {
    BOOK,
    CRAFTING_LEVEL,
    Dave,
    Golem,
    MOULD,
    Priest,
    Stage,
    hasCraft,
    hasMendedGolem,
    hasSlainDelrith,
    sigilsOf,
    stageOf,
    stateOf,
} from './stages';

/**
 * The pages as RuneScape has them (its wiki's Transcript:Shadow of the Storm/Journal), stage by stage, with its words in yellow in the red of
 * 2006 and those in grey struck through. Its own wrapping has no line breaks to tell of, so ours are the journal's.
 *
 * UNVERIFIED (CQ-110 k): that the game of 2006 had the same words. Old School's wiki has no page of this journal, and the two games had parted
 * by then for good: RuneScape may have tidied them since. Ours are the lines of what is needed before the start, and the one of the sword's
 * power, which stands there no more. A film or picture of any page would settle it.
 */
const needs = (has: boolean, what: string): string => (has ? done(what) : red(what));
const notBegun = (player: Player): string =>
    journal(
        `I can start this quest by speaking to ${red('Father Reen')} in ${red('Al Kharid')}.`,
        '',
        'Before I begin I must have completed:',
        needs(hasSlainDelrith(player), 'Demon Slayer'),
        needs(hasMendedGolem(player), 'The Golem'),
        'I also need:',
        needs(hasCraft(player), `Level ${CRAFTING_LEVEL} Crafting`),
    );

/** Paragraphs with an empty line between them. */
const page = (...paragraphs: string[]): string => journal(...paragraphs.flatMap((text, index) => (index === 0 ? [text] : ['', text])));

const sigilStillToMake = (player: Player): string =>
    player.inventory.has(MOULD)
        ? `${red('Denath')} told me to make myself a ${red('demonic sigil')}. I have the ${red('sigil mould')}, and now I need to cast the sigil from ${red('silver')}.`
        : `${red('Denath')} told me to make myself a ${red('demonic sigil')} out of silver. I should speak to the wizards and find out which one has the ${red('sigil mould')}.`;

/** Of the book that Josef hid. */
const ofTheBook = (player: Player): string[] => {
    const stage = stageOf(player);
    if (stage >= Stage.bookRead) {
        return [
            done(
                'I found a book that one of the wizards hid in the ruins when he tried to run away from the group. Matthew thinks that Denath is not telling the wizards his true plans. I told him I was planning to slay Agrith Naar.',
            ),
        ];
    }
    if (player.inventory.has(BOOK)) {
        return [`I found a ${red('book')} that another wizard hid in the ruins. I should show it to ${red('Matthew')}.`];
    }
    const stolen = `${red('Matthew')} told me that another wizard stole a book from ${red('Denath')} and tried to run away.`;
    if (stage === Stage.knowsOfKiln) {
        return [`${stolen} The ${red('golem')} told me it saw the wizard hide the book in one of the ${red('broken kilns')}.`];
    }
    return stage === Stage.knowsOfBook ? [`${stolen} I should look for it.`] : [];
};

const inTheGroup = (player: Player): string =>
    page(
        done(
            'I infiltrated a group of dark wizards that is planning to summon the demon Agrith Naar, so that I can slay the demon when it appears.',
        ),
        ...ofTheBook(player),
        ...(sigilsOf(player) > 0
            ? [
                  done('I made a demonic sigil, which I will need in the summoning ritual.'),
                  `I should make sure that I have ${red('Silverlight')} with me and wait in the throne room for the ritual to start.`,
              ]
            : [sigilStillToMake(player)]),
    );

const WENT_WRONG =
    'I joined a group of dark wizards in Uzer who were going to summon the demon Agrith Naar, so that I could kill the demon when it was summoned. But the leader of the group, Denath, turned out to be Agrith Naar in human form, and the summoning ritual actually returned him to his own dimension where he would be far more powerful!';
const SUMMONED_AGAIN = `${WENT_WRONG} I assembled the surviving wizards, Fr. Badden, Fr. Reen and the golem, and we summoned Agrith Naar.`;
const SLAIN = `${SUMMONED_AGAIN} I killed Agrith Naar using Silverlight.`;

const HOW_MANY = ['', 'one', 'two', 'three', 'four'];
const gathersPeople = (player: Player): string => {
    const { dave, badden, reen, golem } = stateOf(player);
    const come = [
        // He has run no farther than the passage
        dave < Dave.walksOff ? null : 'I convinced Dave (who had tried to run away) to return and help with the ritual.',
        badden < Priest.walksOff ? null : 'I convinced Fr. Badden to help me with the ritual.',
        reen < Priest.walksOff ? null : 'I convinced Fr. Reen to help me with the ritual.',
        golem < Golem.reprogrammed ? null : 'I convinced the golem to help with the ritual.',
    ].filter(line => line !== null);
    const left = HOW_MANY.length - 1 - come.length;
    return page(
        done(`${WENT_WRONG} Agrith Naar has already killed two of the wizards.`),
        ...come.map(done),
        ...(golem === Golem.refused
            ? [
                  `The ${red('golem')} will only be able to help with the ritual once I have reprogrammed it so that it can go through the portal.`,
              ]
            : []),
        left > 0
            ? `I need to find ${red(HOW_MANY[left])} more ${left === 1 ? 'person' : 'people'} to help with the ritual, so that I can summon ${red('Agrith Naar')} again and slay him.`
            : `Now I have enough people, I should lead them in the ritual so that I can slay ${red('Agrith Naar')}.`,
    );
};

export const STORM_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: notBegun,
    [Stage.started]: page(
        done(
            'I talked to Fr. Reen in Al Kharid. He told me that a group of dark wizards led by Denath is planning to summon a demon, and wants me to slay the demon once it is summoned.',
        ),
        `Reen asked me to speak to his partner ${red('Badden')} who is in ${red('Uzer')}.`,
    ),
    ...Object.fromEntries(
        [
            [
                Stage.infiltrates,
                `I need to infiltrate the group of dark wizards led by ${red('Denath')}, so that I can be in a position to slay ${red('Agrith Naar')} when they summon him.`,
            ] as const,
            [
                Stage.inGroup,
                `I have got into the throne room where the group is meeting, but I still need to talk to ${red('Denath')} to join the group.`,
            ] as const,
        ].map(([stage, now]) => [
            stage,
            page(done('I talked to Fr. Reen in Al Kharid and Fr. Badden in Uzer and agreed to help them slay the demon Agrith Naar.'), now),
        ]),
    ),
    ...Object.fromEntries([Stage.knowsWords, Stage.knowsOfBook, Stage.knowsOfKiln, Stage.bookRead].map(stage => [stage, inTheGroup])),
    [Stage.firstRitual]: page(
        done(
            'I infiltrated a group of dark wizards that is planning to summon the demon Agrith Naar, so that I can slay the demon when it appears.',
        ),
        `${red('Denath')} has started the summoning ritual. I should take my place in the circle and lead the group in the ${red('incantation')} using my ${red('demonic sigil')}.`,
    ),
    [Stage.denathGone]: page(
        done(WENT_WRONG),
        `Three of the ${red('wizards')} ran away. I should convince them to come back so that we can perform the ritual again and I can kill ${red('Agrith Naar')}.`,
    ),
    [Stage.tanyaDead]: gathersPeople,
    [Stage.eightAgain]: gathersPeople,
    [Stage.demonHere]: page(done(SUMMONED_AGAIN), `Now I must slay ${red('Agrith Naar')} using ${red('Silverlight')}!`),
    [Stage.demonDead]: page(done(SLAIN), `The power of the sword can go into any combat skill. I must ${red('choose')} which.`),
    complete: page(done(SLAIN), QUEST_COMPLETE),
};
