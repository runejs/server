import type { QuestJournalHandler } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { QUEST_COMPLETE, done, journal, red } from '@plugins/quests/journal-text';
import { CRAFTING_LEVEL, SIGIL, Stage, hasCraft, hasMendedGolem, hasSlainDelrith, missing, stageOf } from './stages';

/**
 * UNVERIFIED (CQ-110 k): the wording of every line: no source has a page of this journal, not even of today. A page says no more than the recorded
 * talk does at its stage, in the player's own voice as the other journals of 2006 have it (coordinator, 26 December 2026). A film or picture
 * of any page would settle it.
 */
const needs = (has: boolean, what: string): string => (has ? done(what) : red(what));
const notBegun = (player: Player): string =>
    journal(
        `I can start this quest by speaking to ${red('Father Reen')}, who is\nsouth of the bank in ${red('Al Kharid')}.`,
        '',
        'Before I begin I must have completed:',
        needs(hasSlainDelrith(player), 'Demon Slayer'),
        needs(hasMendedGolem(player), 'The Golem'),
        'I also need:',
        needs(hasCraft(player), `Level ${CRAFTING_LEVEL} Crafting`),
    );

/** What has been done, each with the stage from which it stands behind the player. */
const BEHIND: [number, string][] = [
    [Stage.infiltrates, 'I have spoken to Father Badden in Uzer.'],
    [Stage.inGroup, `I have convinced Evil Dave that I am evil and joined\nDenath's group.`],
    [Stage.knowsWords, 'Denath has told me the words of the incantation.'],
    [Stage.knowsOfBook, 'Matthew has told me what happened to Josef.'],
    [Stage.knowsOfKiln, 'The golem saw Josef hide his book in one of the kilns.'],
    [Stage.bookRead, 'I have shown the book to Matthew.'],
    [Stage.denathGone, `We performed the ritual, but Denath was Agrith-Naar\nhimself, and we have sent him home.`],
    [Stage.eightAgain, 'I have brought eight people together again.'],
    [Stage.demonDead, 'I have slain Agrith-Naar.'],
];

const NEXT: Record<number, string> = {
    [Stage.started]: `I should meet ${red('Father Badden')} in the ruins of ${red('Uzer')}.`,
    [Stage.infiltrates]: `I must find some way to convince the ${red('dark wizards')} in the\ntemple under ${red('Uzer')} that I am one of them.`,
    [Stage.inGroup]: `I should ask ${red('Denath')} what I have to do.`,
    [Stage.knowsWords]: `I need a ${red('demonic sigil')}, for which one of the wizards has the\nmould. I should also find out what became of ${red('Josef')}.`,
    [Stage.knowsOfBook]: `Josef has hidden a ${red('book')} somewhere in the ruins. Perhaps\nsomebody in ${red('Uzer')} saw him.`,
    [Stage.knowsOfKiln]: `I should look for the ${red('book')} in the ${red('broken kilns')} and take it to\n${red('Matthew')}.`,
    [Stage.bookRead]: `The ritual will begin soon. I must have ${red('Silverlight')} and a\n${red('demonic sigil')} with me.`,
    [Stage.firstRitual]: `I should take my place in the circle, ${red('chant')} with my sigil\nand say the words as ${red('Denath')} taught me.`,
    [Stage.eightAgain]: `I should take my place at the head of the circle and say the\nwords the other way round, as they are in the ${red('book')}.`,
    [Stage.demonHere]: `I must slay ${red('Agrith-Naar')}. Only ${red('Silverlight')} can finish him.`,
    [Stage.demonDead]: `The power of the sword can go into any combat skill. I must\n${red('choose')} which.`,
};

const next = (player: Player): string => {
    const stage = stageOf(player);
    if (stage === Stage.denathGone || stage === Stage.tanyaDead) {
        const left = missing(player);
        return left
            ? `I need ${red(`${left} more ${left === 1 ? 'person' : 'people'}`)} for the ritual, each with a ${red('sigil')}${player.inventory.has(SIGIL) ? '' : ', and one for myself'}.`
            : `I should speak to ${red('Matthew')} when I am ready.`;
    }
    return NEXT[stage] ?? '';
};

const page = (player: Player): string => {
    const stage = stageOf(player);
    return journal(
        done('Father Reen has asked me to help kill the demon\nAgrith-Naar.'),
        ...BEHIND.filter(([from]) => stage >= from).map(([, line]) => done(line)),
        '',
        next(player),
    );
};

const stages = Object.values(Stage).filter(stage => stage !== Stage.notStarted);

export const STORM_JOURNAL: QuestJournalHandler = {
    0: notBegun,
    ...Object.fromEntries(stages.map(stage => [stage, page])),
    complete: journal(
        done('Father Reen has asked me to help kill the demon\nAgrith-Naar.'),
        ...BEHIND.map(([, line]) => done(line)),
        '',
        QUEST_COMPLETE,
    ),
};
