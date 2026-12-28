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
    SIGIL,
    Stage,
    hasCraft,
    hasMendedGolem,
    hasSlainDelrith,
    missing,
    stageOf,
    stateOf,
} from './stages';

/**
 * RuneScape's own journal (its wiki's Transcript:Shadow of the Storm/Journal), page by page.
 *
 * UNVERIFIED (CQ-110 k): that it read so in 2006, for that page has no date; that the page before the quest lists what one must have done, which it
 * does not; and where one's own things decide (the mould, a sigil, the book), that a line is there while they are carried. A film or picture of
 * any page would settle it.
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

const DENATH = red('Denath');
const DEMON = red('Agrith Naar');

const TURNED_OUT =
    'I joined a group of dark wizards in Uzer who were going to summon the demon Agrith Naar, so that I could kill the demon when it was summoned. ' +
    'But the leader of the group, Denath, turned out to be Agrith Naar in human form, and the summoning ritual actually returned him to his own ' +
    'dimension where he would be far more powerful!';
const SUMMONED = `${TURNED_OUT} I assembled the surviving wizards, Fr. Badden, Fr. Reen and the golem, and we summoned Agrith Naar.`;
const KILLED = done(`${SUMMONED} I killed Agrith Naar using Silverlight.`);

const theBook = (player: Player): string[] => {
    const stage = stageOf(player);
    if (stage >= Stage.bookRead) {
        return [
            done(
                'I found a book that one of the wizards hid in the ruins when he tried to run away from the group. Matthew thinks that Denath is not ' +
                    'telling the wizards his true plans. I told him I was planning to slay Agrith Naar.',
            ),
        ];
    }
    if (stage < Stage.knowsOfBook) {
        return [];
    }
    if (player.inventory.has(BOOK)) {
        return [`I found a ${red('book')} that another wizard hid in the ruins. I should show it to ${red('Matthew')}.`];
    }
    const stolen = `${red('Matthew')} told me that another wizard stole a book from ${DENATH} and tried to run away.`;
    return [
        stage < Stage.knowsOfKiln
            ? `${stolen} I should look for it.`
            : `${stolen} The ${red('golem')} told me it saw the wizard hide the book in one of the ${red('broken kilns')}.`,
    ];
};

const theSigil = (player: Player): string[] => {
    if (player.inventory.has(SIGIL)) {
        return [
            done('I made a demonic sigil, which I will need in the summoning ritual.'),
            stageOf(player) === Stage.firstRitual
                ? `${DENATH} has started the summoning ritual. I should take my place in the circle and lead the group in the ${red('incantation')} using my ${red('demonic sigil')}.`
                : `I should make sure that I have ${red('Silverlight')} with me and wait in the throne room for the ritual to start.`,
        ];
    }
    return [
        player.inventory.has(MOULD)
            ? `${DENATH} told me to make myself a ${red('demonic sigil')}. I have the ${red('sigil mould')}, and now I need to cast the sigil from ${red('silver')}.`
            : `${DENATH} told me to make myself a ${red('demonic sigil')} out of silver. I should speak to the wizards and find out which one has the ${red('sigil mould')}.`,
    ];
};

const theOthers = (player: Player): string[] => {
    const { dave, badden, reen, golem } = stateOf(player);
    const come: [boolean, string][] = [
        [dave >= Dave.walksOff, 'I convinced Dave (who had tried to run away) to return and help with the ritual.'],
        [badden >= Priest.walksOff, 'I convinced Fr. Badden to help me with the ritual.'],
        [reen >= Priest.walksOff, 'I convinced Fr. Reen to help me with the ritual.'],
        [golem >= Golem.reprogrammed, 'I convinced the golem to help with the ritual.'],
    ];
    const left = missing(player);
    const isEnough = left === 0 || stageOf(player) >= Stage.eightAgain;
    return [
        ...come.filter(([has]) => has).map(([, line]) => done(line)),
        ...(golem === Golem.refused
            ? [
                  `The ${red('golem')} will only be able to help with the ritual once I have reprogrammed it so that it can go through the portal.`,
              ]
            : []),
        isEnough
            ? `Now I have enough people, I should lead them in the ritual so that I can slay ${DEMON}.`
            : `I need to find ${red(['one', 'two', 'three', 'four'][left - 1])} more ${left === 1 ? 'person' : 'people'} to help with the ritual, so that I can summon ${DEMON} again and slay him.`,
    ];
};

const INFILTRATED = done(
    'I infiltrated a group of dark wizards that is planning to summon the demon Agrith Naar, so that I can slay the demon when it appears.',
);
const AGREED = done('I talked to Fr. Reen in Al Kharid and Fr. Badden in Uzer and agreed to help them slay the demon Agrith Naar.');

const making = (player: Player): string => journal(INFILTRATED, ...theBook(player), ...theSigil(player));
const gathering = (player: Player): string =>
    journal(done(`${TURNED_OUT} Agrith Naar has already killed two of the wizards.`), ...theOthers(player));

export const STORM_JOURNAL: QuestJournalHandler = {
    [Stage.notStarted]: notBegun,
    [Stage.started]: journal(
        done(
            'I talked to Fr. Reen in Al Kharid. He told me that a group of dark wizards led by Denath is planning to summon a demon, and wants me to ' +
                'slay the demon once it is summoned.',
        ),
        `Reen asked me to speak to his partner ${red('Badden')} who is in ${red('Uzer')}.`,
    ),
    [Stage.infiltrates]: journal(
        AGREED,
        `I need to infiltrate the group of dark wizards led by ${DENATH}, so that I can be in a position to slay ${DEMON} when they summon him.`,
    ),
    [Stage.inGroup]: journal(
        AGREED,
        `I have got into the throne room where the group is meeting, but I still need to talk to ${DENATH} to join the group.`,
    ),
    [Stage.knowsWords]: making,
    [Stage.knowsOfBook]: making,
    [Stage.knowsOfKiln]: making,
    [Stage.bookRead]: making,
    [Stage.firstRitual]: making,
    [Stage.denathGone]: journal(
        done(TURNED_OUT),
        `Three of the ${red('wizards')} ran away. I should convince them to come back so that we can perform the ritual again and I can kill ${DEMON}.`,
    ),
    [Stage.tanyaDead]: gathering,
    [Stage.eightAgain]: gathering,
    [Stage.demonHere]: journal(done(SUMMONED), `Now I must slay ${DEMON} using ${red('Silverlight')}!`),
    // The skill is still to be chosen, for which no journal has a line
    [Stage.demonDead]: KILLED,
    complete: journal(KILLED, '', QUEST_COMPLETE),
};
